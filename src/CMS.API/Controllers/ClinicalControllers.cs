using CMS.Application.Appointments;
using CMS.Application.Encounters;
using CMS.Application.Notifications;
using CMS.Application.StaffServices;
using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Staff & Doctor Management Controller.
/// Provides endpoints for retrieving doctor schedules, specialties, and staff profiles.
/// DEVELOPER NOTE: All methods read the current tenant from HttpContext.Items["TenantId"]
/// populated by TenantMiddleware to ensure multi-clinic data isolation.
/// </summary>
[ApiController]
[Route("api/v1/[controller]")]
public class StaffController : ControllerBase
{
    private readonly StaffAndDoctorService _staffService;

    public StaffController(StaffAndDoctorService staffService)
    {
        _staffService = staffService;
    }

    [HttpGet("doctors")]
    public async Task<IActionResult> GetDoctors()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var doctors = await _staffService.GetDoctorsAsync(tenantId);
        return Ok(ApiResponse<List<DoctorDto>>.Ok(doctors));
    }

    [HttpGet("doctors/{doctorId}/schedules")]
    public async Task<IActionResult> GetDoctorSchedules(int doctorId)
    {
        var schedules = await _staffService.GetDoctorSchedulesAsync(doctorId);
        return Ok(ApiResponse<List<DoctorScheduleDto>>.Ok(schedules));
    }

    [HttpGet("specializations")]
    public async Task<IActionResult> GetSpecializations()
    {
        var list = await _staffService.GetSpecializationsAsync();
        return Ok(ApiResponse<List<SpecializationDto>>.Ok(list));
    }

    [HttpGet]
    [HttpGet("all")]
    public async Task<IActionResult> GetAllStaff()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var list = await _staffService.GetAllStaffAsync(tenantId);
        return Ok(ApiResponse<List<StaffDetailDto>>.Ok(list));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateStaff(int id, [FromBody] UpdateStaffDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        dto.Id = id;
        var success = await _staffService.UpdateStaffAsync(tenantId, dto);
        return Ok(ApiResponse<object>.Ok(new { Success = success, StaffId = id }));
    }
}

/// <summary>
/// Appointments Scheduling & Status Management Controller.
/// Handles patient booking, calendar views, pagination, status changes, and rescheduling.
/// </summary>
[ApiController]
[Route("api/v1/[controller]")]
public class AppointmentsController : ControllerBase
{
    private readonly AppointmentService _appointmentService;
    private readonly IDbConnectionFactory _dbFactory;
    private readonly SmsGatewayService _smsService;
    private readonly ILogger<AppointmentsController> _logger;

    public AppointmentsController(
        AppointmentService appointmentService,
        IDbConnectionFactory dbFactory,
        SmsGatewayService smsService,
        ILogger<AppointmentsController> logger)
    {
        _appointmentService = appointmentService;
        _dbFactory = dbFactory;
        _smsService = smsService;
        _logger = logger;
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateAppointmentDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        bool isFacialReq = string.Equals(dto.AppointmentType, "Facial", StringComparison.OrdinalIgnoreCase);

        // Block double-booking for same date & time:
        // - If Facial: block regardless of doctor
        // - If Clinic: block if same doctor (or both unassigned)
        using (var checkConn = _dbFactory.CreateConnection())
        {
            if (isFacialReq)
            {
                int facialConflict = await checkConn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM Appointments WITH (NOLOCK)
                    WHERE TenantId = @TenantId
                      AND StatusId <> 4
                      AND AppointmentType = 'Facial'
                      AND SlotDateTime = @SlotDateTime",
                    new { TenantId = tenantId, dto.SlotDateTime });

                if (facialConflict > 0)
                {
                    return Conflict(ApiResponse<object>.Fail("A facial appointment is already scheduled for this date and time."));
                }
            }
            else
            {
                int clinicConflict = await checkConn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM Appointments WITH (NOLOCK)
                    WHERE TenantId = @TenantId
                      AND StatusId <> 4
                      AND ISNULL(AppointmentType, 'Clinic') = 'Clinic'
                      AND SlotDateTime = @SlotDateTime
                      AND ((@DoctorId IS NOT NULL AND DoctorId = @DoctorId) OR (@DoctorId IS NULL AND DoctorId IS NULL))",
                    new { TenantId = tenantId, dto.SlotDateTime, DoctorId = dto.DoctorId.HasValue && dto.DoctorId.Value > 0 ? dto.DoctorId : (int?)null });

                if (clinicConflict > 0)
                {
                    return Conflict(ApiResponse<object>.Fail("A clinic appointment is already scheduled for this doctor at the selected date and time."));
                }
            }
        }

        var dtoWithTenant = dto with { TenantId = tenantId };
        int appointmentId = await _appointmentService.CreateAppointmentAsync(dtoWithTenant);

        // Automated SMS when holding/scheduling an appointment (Clinic vs Facial)
        try
        {
            bool isFacial = string.Equals(dto.AppointmentType, "Facial", StringComparison.OrdinalIgnoreCase);
            string triggerKey = isFacial ? "FacialAppointment" : "ClinicAppointment";
            if (await _smsService.IsAutomationTriggerEnabledAsync(tenantId, triggerKey))
            {
                using var conn = _dbFactory.CreateConnection();
                var patient = await conn.QueryFirstOrDefaultAsync<(string PatientName, string MRN, string? PrimaryPhone)>(@"
                    SELECT LTRIM(RTRIM(FirstName + ' ' + ISNULL(MiddleName + ' ', '') + LastName)) AS PatientName,
                           ISNULL(MRN, '') AS MRN,
                           PrimaryPhone
                    FROM Patients WITH (NOLOCK)
                    WHERE Id = @PatientId AND TenantId = @TenantId",
                    new { PatientId = dto.PatientId, TenantId = tenantId });

                if (!string.IsNullOrWhiteSpace(patient.PrimaryPhone))
                {
                    string doctorName = "Attending Specialist";
                    if (dto.DoctorId.HasValue && dto.DoctorId.Value > 0)
                    {
                        doctorName = await conn.QueryFirstOrDefaultAsync<string>(@"
                            SELECT ISNULL(NULLIF(st.Title, '') + ' ', 'Dr. ') + st.FirstName + ' ' + ISNULL(st.MiddleName + ' ', '') + st.LastName
                            FROM Doctors d WITH (NOLOCK)
                            JOIN Staff st WITH (NOLOCK) ON st.Id = d.StaffId
                            WHERE d.Id = @DoctorId",
                            new { DoctorId = dto.DoctorId.Value }) ?? "Attending Specialist";
                    }

                    string reason = string.IsNullOrWhiteSpace(dto.ReasonForVisit)
                        ? (isFacial ? "Facial Treatment" : "Consultation")
                        : dto.ReasonForVisit.Trim();
                    string dateStr = dto.SlotDateTime.ToString("MMM dd, yyyy");
                    string timeStr = dto.SlotDateTime.ToString("hh:mm tt");

                    string defaultTpl = isFacial
                        ? "Hello [CLIENT NAME],\n" +
                          "Thank you for choosing Huderma Aesthetic & Facial Care!\n" +
                          "Your facial appointment has been successfully scheduled.\n" +
                          "Facial Appointment Details:\n" +
                          "Client Name: [CLIENT NAME]\n" +
                          "Card Number: [CARD NUMBER]\n" +
                          "Treatment / Service: [REASON FOR VISIT]\n" +
                          "Date: [DATE]\n" +
                          "Time: [TIME]\n" +
                          "Specialist: [DOCTOR NAME]\n" +
                          "We look forward to pampering you at Huderma!\n" +
                          "Huderma – LOVE YOUR SKIN"
                        : "Hello [PATIENT NAME],\n" +
                          "Thank you for choosing Huderma Dermatology & Aesthetic Clinic.\n" +
                          "Your clinic appointment has been successfully scheduled.\n" +
                          "Appointment Details:\n" +
                          "Patient Name: [PATIENT NAME]\n" +
                          "Card Number: [CARD NUMBER]\n" +
                          "Reason For Visit: [REASON FOR VISIT]\n" +
                          "Date: [DATE]\n" +
                          "Time: [TIME]\n" +
                          "Doctor/Specialist: [DOCTOR NAME]\n" +
                          "We look forward to welcoming you.\n" +
                          "Thank you for trusting Huderma!";

                    string tpl = await _smsService.GetAutomationTemplateAsync(tenantId, triggerKey, defaultTpl);
                    string smsBody = tpl
                        .Replace("[PATIENT NAME]", patient.PatientName)
                        .Replace("[CLIENT NAME]", patient.PatientName)
                        .Replace("[CARD NUMBER]", patient.MRN)
                        .Replace("AP-[XXXX]", patient.MRN)
                        .Replace("[REASON FOR VISIT]", reason)
                        .Replace("[DATE]", dateStr)
                        .Replace("[TIME]", timeStr)
                        .Replace("[DOCTOR NAME]", doctorName);

                    await _smsService.SendSmsAsync(tenantId, patient.PrimaryPhone, smsBody, isFacial ? "FacialAppointmentScheduled" : "AppointmentScheduled", dto.PatientId);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to send appointment scheduled SMS for appointment {AppointmentId}", appointmentId);
        }

        return Ok(ApiResponse<object>.Ok(new { AppointmentId = appointmentId }));
    }

    [HttpGet]
    public async Task<IActionResult> GetAllAppointments(
        [FromQuery] DateTime? startDate,
        [FromQuery] DateTime? endDate,
        [FromQuery] int? doctorId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        [FromQuery] int? limit = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        int effectivePageSize = limit.HasValue && limit.Value > 0 ? limit.Value : Math.Clamp(pageSize, 1, 200);
        int effectivePage = Math.Max(1, page);

        var (list, total) = await _appointmentService.GetPagedAppointmentsAsync(tenantId, startDate, endDate, doctorId, effectivePage, effectivePageSize);
        var meta = new PaginationMeta(total, effectivePage, effectivePageSize, (int)Math.Ceiling((double)total / effectivePageSize));
        return Ok(ApiResponse<List<AppointmentDto>>.Ok(list, meta));
    }

    [HttpGet("doctor/{doctorId}")]
    public async Task<IActionResult> GetDoctorAppointments(int doctorId, [FromQuery] DateTime date)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var appointments = await _appointmentService.GetDoctorAppointmentsAsync(tenantId, doctorId, date);
        return Ok(ApiResponse<List<AppointmentDto>>.Ok(appointments));
    }

    [HttpPut("{id}/status")]
    public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateAppointmentStatusDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using (var checkConn = _dbFactory.CreateConnection())
        {
            var createdAt = await checkConn.ExecuteScalarAsync<DateTime?>(
                "SELECT CreatedAt FROM Appointments WITH (NOLOCK) WHERE Id = @Id AND TenantId = @TenantId",
                new { Id = id, TenantId = tenantId });
            if (createdAt.HasValue && (DateTime.Now - createdAt.Value).TotalHours > 24)
            {
                return BadRequest(ApiResponse<object>.Fail("This appointment is locked because more than 24 hours have passed since it was created."));
            }
        }
        var success = await _appointmentService.UpdateAppointmentStatusAsync(tenantId, id, dto.StatusId, dto.CancelReason);

        if (success && dto.StatusId == 4)
        {
            try
            {
                using var conn = _dbFactory.CreateConnection();
                var info = await conn.QueryFirstOrDefaultAsync<(int PatientId, string PatientName, string? PrimaryPhone, DateTime SlotDateTime, string? ReasonForVisit)>(@"
                    SELECT a.PatientId,
                           LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                           p.PrimaryPhone,
                           a.SlotDateTime,
                           a.ReasonForVisit
                    FROM Appointments a WITH (NOLOCK)
                    JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
                    WHERE a.Id = @AppointmentId AND a.TenantId = @TenantId",
                    new { AppointmentId = id, TenantId = tenantId });

                if (!string.IsNullOrWhiteSpace(info.PrimaryPhone))
                {
                    string reason = string.IsNullOrWhiteSpace(info.ReasonForVisit) ? "Consultation" : info.ReasonForVisit.Trim();
                    string smsBody =
                        $"Hello {info.PatientName},\n" +
                        $"This is to inform you that your appointment at Huderma Dermatology & Aesthetic Clinic has been cancelled.\n" +
                        $"Appointment Details:\n" +
                        $"Reson for Visit: {reason}\n" +
                        $"Date: {info.SlotDateTime:MMM dd, yyyy}\n" +
                        $"Time: {info.SlotDateTime:hh:mm tt}\n" +
                        $"If you would like to schedule a new appointment, please contact our team.\n" +
                        $"Thank you for your understanding.\n" +
                        $"Huderma Dermatology & Aesthetic Clinic";

                    await _smsService.SendSmsAsync(tenantId, info.PrimaryPhone, smsBody, "AppointmentCancelled", info.PatientId);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to send appointment cancelled SMS for appointment {AppointmentId}", id);
            }
        }

        return Ok(ApiResponse<object>.Ok(new { Success = success, AppointmentId = id }));
    }

    [HttpPut("{id}/reschedule")]
    public async Task<IActionResult> Reschedule(int id, [FromBody] RescheduleAppointmentDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;

        // Capture old appointment date/details before rescheduling & check 24h lock + conflicts
        (int PatientId, string PatientName, string? PrimaryPhone, DateTime OldSlotDateTime, string? ReasonForVisit, int? DoctorId, string? AppointmentType, DateTime CreatedAt) prev = default;
        using (var conn = _dbFactory.CreateConnection())
        {
            prev = await conn.QueryFirstOrDefaultAsync<(int PatientId, string PatientName, string? PrimaryPhone, DateTime OldSlotDateTime, string? ReasonForVisit, int? DoctorId, string? AppointmentType, DateTime CreatedAt)>(@"
                SELECT a.PatientId,
                       LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                       p.PrimaryPhone,
                       a.SlotDateTime AS OldSlotDateTime,
                       a.ReasonForVisit,
                       a.DoctorId,
                       ISNULL(a.AppointmentType, 'Clinic') AS AppointmentType,
                       a.CreatedAt
                FROM Appointments a WITH (NOLOCK)
                JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
                WHERE a.Id = @AppointmentId AND a.TenantId = @TenantId",
                new { AppointmentId = id, TenantId = tenantId });

            if (prev.CreatedAt != default && (DateTime.Now - prev.CreatedAt).TotalHours > 24)
            {
                return BadRequest(ApiResponse<object>.Fail("This appointment is locked because more than 24 hours have passed since it was created."));
            }

            bool isFacialAppt = string.Equals(prev.AppointmentType, "Facial", StringComparison.OrdinalIgnoreCase);
            if (isFacialAppt)
            {
                int facialConflict = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM Appointments WITH (NOLOCK)
                    WHERE TenantId = @TenantId
                      AND Id <> @Id
                      AND StatusId <> 4
                      AND AppointmentType = 'Facial'
                      AND SlotDateTime = @SlotDateTime",
                    new { TenantId = tenantId, Id = id, SlotDateTime = dto.NewSlotDateTime });
                if (facialConflict > 0)
                    return Conflict(ApiResponse<object>.Fail("A facial appointment is already scheduled for this date and time."));
            }
            else
            {
                int clinicConflict = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM Appointments WITH (NOLOCK)
                    WHERE TenantId = @TenantId
                      AND Id <> @Id
                      AND StatusId <> 4
                      AND ISNULL(AppointmentType, 'Clinic') = 'Clinic'
                      AND SlotDateTime = @SlotDateTime
                      AND ((@DoctorId IS NOT NULL AND DoctorId = @DoctorId) OR (@DoctorId IS NULL AND DoctorId IS NULL))",
                    new { TenantId = tenantId, Id = id, SlotDateTime = dto.NewSlotDateTime, DoctorId = prev.DoctorId });
                if (clinicConflict > 0)
                    return Conflict(ApiResponse<object>.Fail("A clinic appointment is already scheduled for this doctor at the selected date and time."));
            }
        }

        var success = await _appointmentService.RescheduleAppointmentAsync(tenantId, id, dto.NewSlotDateTime, dto.DurationMinutes);

        if (success && !string.IsNullOrWhiteSpace(prev.PrimaryPhone))
        {
            try
            {
                string reason = string.IsNullOrWhiteSpace(prev.ReasonForVisit) ? "Consultation" : prev.ReasonForVisit.Trim();
                string smsBody =
                    $"Hello {prev.PatientName},\n" +
                    $"Your appointment at Huderma Dermatology & Aesthetic Clinic has been successfully rescheduled.\n" +
                    $"Updated Appointment Details:\n" +
                    $"Reson for Visit: {reason}\n" +
                    $"Previous Date: {prev.OldSlotDateTime:MMM dd, yyyy}\n" +
                    $"New Date: {dto.NewSlotDateTime:MMM dd, yyyy}\n" +
                    $"New Time: {dto.NewSlotDateTime:hh:mm tt}\n" +
                    $"Please take note of your updated appointment schedule.\n" +
                    $"Thank you for your understanding, and we look forward to seeing you!\n" +
                    $"Huderma Dermatology & Aesthetic Clinic";

                await _smsService.SendSmsAsync(tenantId, prev.PrimaryPhone, smsBody, "AppointmentRescheduled", prev.PatientId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to send appointment rescheduled SMS for appointment {AppointmentId}", id);
            }
        }

        return Ok(ApiResponse<object>.Ok(new { Success = success, AppointmentId = id }));
    }
}

/// <summary>
/// Clinical Encounters Controller.
/// Manages patient visits, ICD-10 diagnostic entries, and minor surgical/clinical procedures.
/// </summary>
[ApiController]
[Route("api/v1/[controller]")]
public class EncountersController : ControllerBase
{
    private readonly EncounterService _encounterService;

    public EncountersController(EncounterService encounterService)
    {
        _encounterService = encounterService;
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateEncounterDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        dto.TenantId = tenantId;
        int encounterId = await _encounterService.CreateEncounterAsync(dto);
        return Ok(ApiResponse<object>.Ok(new { EncounterId = encounterId }));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] CreateEncounterDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        dto.TenantId = tenantId;
        dto.Id = id;
        int encounterId = await _encounterService.CreateEncounterAsync(dto);
        return Ok(ApiResponse<object>.Ok(new { EncounterId = encounterId, Success = true }));
    }

    [HttpDelete("patient/{patientId:int}/reverse")]
    public async Task<IActionResult> ReverseClinicalData(int patientId, [FromQuery] DateTime? date = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        DateTime targetDate = date?.Date ?? DateTime.UtcNow.Date;
        int reversedCount = await _encounterService.ReverseClinicalDataAsync(tenantId, patientId, targetDate);
        return Ok(ApiResponse<object>.Ok(new { PatientId = patientId, Date = targetDate, ReversedRecordsCount = reversedCount }));
    }

    [HttpPost("{encounterId}/diagnoses")]
    public async Task<IActionResult> AddDiagnosis(int encounterId, [FromBody] CreateDiagnosisDto dto)
    {
        var dtoWithEncounter = dto with { EncounterId = encounterId };
        await _encounterService.AddDiagnosisAsync(dtoWithEncounter);
        return Ok(ApiResponse<string>.Ok("Diagnosis added."));
    }

    [HttpGet("patient/{patientId}")]
    public async Task<IActionResult> GetPatientEncounters(int patientId)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var encounters = await _encounterService.GetPatientEncountersAsync(tenantId, patientId);
        return Ok(ApiResponse<List<EncounterDto>>.Ok(encounters));
    }

    [HttpGet("patient/{patientId}/procedures")]
    public async Task<IActionResult> GetPatientProcedures(int patientId)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var procedures = await _encounterService.GetPatientProceduresAsync(tenantId, patientId);
        return Ok(ApiResponse<List<ProcedureOrderDto>>.Ok(procedures));
    }

    [HttpPost("procedures")]
    public async Task<IActionResult> CreateProcedureOrder([FromBody] CreateProcedureOrderDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        int procId = await _encounterService.CreateProcedureOrderAsync(tenantId, dto);
        return Ok(ApiResponse<object>.Ok(new { ProcedureOrderId = procId }));
    }
}
