using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;

namespace CMS.Application.Appointments;

public class AppointmentService
{
    private readonly IDbConnectionFactory _dbFactory;
    private readonly ICacheService _cache;

    public AppointmentService(IDbConnectionFactory dbFactory, ICacheService cache)
    {
        _dbFactory = dbFactory;
        _cache = cache;
    }

    public async Task<int> CreateAppointmentAsync(CreateAppointmentDto dto)
    {
        using var conn = _dbFactory.CreateConnection();
        // Ensure DoctorId is nullable & AppointmentType column exists (non-destructive DDL)
        await conn.ExecuteAsync(@"
            IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Appointments') AND name = 'DoctorId' AND is_nullable = 0)
                ALTER TABLE dbo.Appointments ALTER COLUMN DoctorId INT NULL;
            IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Appointments') AND name = 'AppointmentType')
                ALTER TABLE dbo.Appointments ADD AppointmentType NVARCHAR(32) NULL;");

        string apptType = string.Equals(dto.AppointmentType, "Facial", StringComparison.OrdinalIgnoreCase) ? "Facial" : "Clinic";
        int newId;

        if (dto.DoctorId.HasValue && dto.DoctorId.Value > 0)
        {
            var p = new DynamicParameters();
            p.Add("@TenantId", dto.TenantId);
            p.Add("@PatientId", dto.PatientId);
            p.Add("@DoctorId", dto.DoctorId.Value);
            p.Add("@SlotDateTime", dto.SlotDateTime);
            p.Add("@DurationMin", dto.DurationMinutes);
            p.Add("@Reason", dto.ReasonForVisit);
            p.Add("@BookedBy", 1);
            p.Add("@NewId", dbType: System.Data.DbType.Int32, direction: System.Data.ParameterDirection.Output);

            await conn.ExecuteAsync("sp_CreateAppointment", p, commandType: System.Data.CommandType.StoredProcedure);
            newId = p.Get<int>("@NewId");

            await conn.ExecuteAsync(
                "UPDATE dbo.Appointments SET AppointmentType = @AppointmentType WHERE Id = @Id",
                new { AppointmentType = apptType, Id = newId });
        }
        else
        {
            newId = await conn.ExecuteScalarAsync<int>(@"
                INSERT INTO dbo.Appointments (
                    TenantId, PatientId, DoctorId, SlotDateTime, DurationMinutes,
                    StatusId, ReasonForVisit, AppointmentType, BookedBy, CreatedAt
                )
                OUTPUT INSERTED.Id
                VALUES (
                    @TenantId, @PatientId, NULL, @SlotDateTime, @DurationMinutes,
                    1, @ReasonForVisit, @AppointmentType, 1, GETDATE()
                );",
                new
                {
                    dto.TenantId,
                    dto.PatientId,
                    dto.SlotDateTime,
                    dto.DurationMinutes,
                    dto.ReasonForVisit,
                    AppointmentType = apptType
                });
        }

        await _cache.RemoveByPrefixAsync($"tenant:{dto.TenantId}:appointments");
        return newId;
    }

    public async Task<List<AppointmentDto>> GetDoctorAppointmentsAsync(byte tenantId, int doctorId, DateTime date)
    {
        var dateStart = date.Date;
        var dateEnd = dateStart.AddDays(1);
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT a.Id, a.PatientId, p.FirstName + ' ' + p.LastName AS PatientName,
                   a.DoctorId, s.FirstName + ' ' + s.LastName AS DoctorName,
                   a.SlotDateTime, a.DurationMinutes, a.StatusId, st.Name AS StatusName,
                   a.ReasonForVisit
            FROM Appointments a WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
            JOIN Doctors d WITH (NOLOCK) ON d.Id = a.DoctorId
            JOIN Staff s WITH (NOLOCK) ON s.Id = d.StaffId
            JOIN AppointmentStatuses st WITH (NOLOCK) ON st.Id = a.StatusId
            WHERE a.TenantId = @TenantId AND a.DoctorId = @DoctorId
              AND a.SlotDateTime >= @DateStart AND a.SlotDateTime < @DateEnd
            ORDER BY a.SlotDateTime";

        return (await conn.QueryAsync<AppointmentDto>(sql, new { TenantId = tenantId, DoctorId = doctorId, DateStart = dateStart, DateEnd = dateEnd })).ToList();
    }

    public async Task<(List<AppointmentDto> Items, int TotalCount)> GetPagedAppointmentsAsync(
        byte tenantId, DateTime? startDate = null, DateTime? endDate = null, int? doctorId = null, int page = 1, int pageSize = 50)
    {
        using var conn = _dbFactory.CreateConnection();
        var start = startDate?.Date ?? DateTime.Today.AddDays(-7);
        var end = endDate?.Date.AddDays(1) ?? DateTime.Today.AddDays(30);
        int offset = (Math.Max(1, page) - 1) * pageSize;

        var whereClause = @"
            FROM Appointments a WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
            LEFT JOIN Doctors d WITH (NOLOCK) ON d.Id = a.DoctorId
            LEFT JOIN Staff s WITH (NOLOCK) ON s.Id = d.StaffId
            JOIN AppointmentStatuses st WITH (NOLOCK) ON st.Id = a.StatusId
            WHERE a.TenantId = @TenantId
              AND (@DoctorId IS NULL OR a.DoctorId = @DoctorId)
              AND a.SlotDateTime >= @Start AND a.SlotDateTime < @End";

        var countSql = "SELECT COUNT(*) " + whereClause;
        var dataSql = @"
            SELECT a.Id,
                   'APT-' + RIGHT('0000' + CAST(a.Id AS VARCHAR(10)), 4) AS AppointmentNumber,
                   a.PatientId,
                   ISNULL(p.MRN, '') AS PatientMRN,
                   p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName AS PatientName,
                   a.DoctorId, ISNULL(s.FirstName + ' ' + s.LastName, '') AS DoctorName,
                   a.SlotDateTime, a.DurationMinutes, a.StatusId, st.Name AS StatusName,
                   a.ReasonForVisit, a.Notes, a.CreatedAt " + whereClause + @"
            ORDER BY a.SlotDateTime DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY";

        var p = new { TenantId = tenantId, DoctorId = doctorId, Start = start, End = end, Offset = offset, PageSize = pageSize };
        int total = await conn.ExecuteScalarAsync<int>(countSql, p);
        var items = (await conn.QueryAsync<AppointmentDto>(dataSql, p)).ToList();
        return (items, total);
    }

    public async Task<List<AppointmentDto>> GetAllAppointmentsAsync(byte tenantId, DateTime? startDate = null, DateTime? endDate = null, int? doctorId = null, int limit = 200)
    {
        using var conn = _dbFactory.CreateConnection();
        var start = startDate?.Date ?? DateTime.Today.AddDays(-7);
        var end = endDate?.Date.AddDays(1) ?? DateTime.Today.AddDays(30);

        var sql = @"
            SELECT TOP (@Limit) a.Id, a.PatientId, p.FirstName + ' ' + p.LastName AS PatientName,
                   a.DoctorId, s.FirstName + ' ' + s.LastName AS DoctorName,
                   a.SlotDateTime, a.DurationMinutes, a.StatusId, st.Name AS StatusName,
                   a.ReasonForVisit, a.Notes, a.CreatedAt
            FROM Appointments a WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
            JOIN Doctors d WITH (NOLOCK) ON d.Id = a.DoctorId
            JOIN Staff s WITH (NOLOCK) ON s.Id = d.StaffId
            JOIN AppointmentStatuses st WITH (NOLOCK) ON st.Id = a.StatusId
            WHERE a.TenantId = @TenantId
              AND (@DoctorId IS NULL OR a.DoctorId = @DoctorId)
              AND a.SlotDateTime >= @Start AND a.SlotDateTime < @End
            ORDER BY a.SlotDateTime DESC";

        return (await conn.QueryAsync<AppointmentDto>(sql, new { TenantId = tenantId, DoctorId = doctorId, Start = start, End = end, Limit = limit })).ToList();
    }

    public async Task<bool> UpdateAppointmentStatusAsync(byte tenantId, int appointmentId, int statusId, string? cancelReason = null)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            UPDATE Appointments
            SET StatusId = @StatusId,
                CancelReason = @CancelReason,
                CancelledAt = CASE WHEN @StatusId = 4 THEN GETDATE() ELSE CancelledAt END,
                UpdatedAt = GETDATE()
            WHERE Id = @AppointmentId AND TenantId = @TenantId";

        var rows = await conn.ExecuteAsync(sql, new { StatusId = statusId, CancelReason = cancelReason, AppointmentId = appointmentId, TenantId = tenantId });
        await _cache.RemoveByPrefixAsync($"tenant:{tenantId}:appointments");
        return rows > 0;
    }

    public async Task<bool> RescheduleAppointmentAsync(byte tenantId, int appointmentId, DateTime newSlotDateTime, byte durationMinutes = 30)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            UPDATE Appointments
            SET SlotDateTime = @NewSlotDateTime,
                DurationMinutes = @DurationMinutes,
                StatusId = 1,
                ReminderSent = 0,
                UpdatedAt = GETDATE()
            WHERE Id = @AppointmentId AND TenantId = @TenantId";

        var rows = await conn.ExecuteAsync(sql, new { NewSlotDateTime = newSlotDateTime, DurationMinutes = durationMinutes, AppointmentId = appointmentId, TenantId = tenantId });
        await _cache.RemoveByPrefixAsync($"tenant:{tenantId}:appointments");
        return rows > 0;
    }
}
