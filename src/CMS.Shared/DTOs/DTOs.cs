namespace CMS.Shared.DTOs;

public record ApiResponse<T>(bool Success, T? Data, string[]? Errors = null, object? Meta = null)
{
    public static ApiResponse<T> Ok(T data, object? meta = null) => new(true, data, null, meta);
    public static ApiResponse<T> Fail(params string[] errors) => new(false, default, errors);
}

public record PaginationMeta(int Total, int Page, int PageSize, int TotalPages);

public record LoginRequest(string Username, string Password, byte TenantId = 1);
public record LoginResponse(string AccessToken, string RefreshToken, int ExpiresInMinutes, UserDto User);
public record RefreshTokenRequest(string RefreshToken);

public record UserDto(int Id, byte TenantId, string Username, string Email, string FirstName, string LastName, string[] Roles, bool MfaEnabled, int? DoctorId = null, int? StaffId = null, bool IsActive = true);

public class PatientDto
{
    public int Id { get; set; }
    public byte TenantId { get; set; }
    public string MRN { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string? MiddleName { get; set; }
    public string LastName { get; set; } = string.Empty;
    public DateTime DateOfBirth { get; set; }
    public int Gender { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? InsuranceProvider { get; set; }
    public decimal? InsuranceCopayPercent { get; set; }
    public string? Allergies { get; set; }
    public string? ChronicConditions { get; set; }
    public string? NationalId { get; set; }
    public string? BloodGroup { get; set; }
    public string? PhotoUrl { get; set; }
    public bool IsActive { get; set; } = true;

    public PatientDto() { }

    public PatientDto(
        int id, byte tenantId, string mrn, string firstName, string? middleName, string lastName,
        DateTime dateOfBirth, int gender, string? primaryPhone, string? email, string? address,
        string? insuranceProvider, string? allergies, bool isActive)
    {
        Id = id;
        TenantId = tenantId;
        MRN = mrn;
        FirstName = firstName;
        MiddleName = middleName;
        LastName = lastName;
        DateOfBirth = dateOfBirth;
        Gender = gender;
        PrimaryPhone = primaryPhone;
        Email = email;
        Address = address;
        InsuranceProvider = insuranceProvider;
        Allergies = allergies;
        IsActive = isActive;
    }
}

public record CreatePatientDto(
    byte TenantId, string? MRN, string FirstName, string? MiddleName, string LastName,
    DateTime DateOfBirth, int Gender, string PrimaryPhone, string? Email, string? Address,
    string? InsuranceProvider, decimal? InsuranceCopayPercent, string? Allergies, string? NationalId = null);

public class AppointmentDto
{
    public int Id { get; set; }
    public string AppointmentNumber { get; set; } = string.Empty;
    public int PatientId { get; set; }
    public string PatientMRN { get; set; } = string.Empty;
    public string PatientName { get; set; } = string.Empty;
    public int? DoctorId { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public DateTime SlotDateTime { get; set; }
    public byte DurationMinutes { get; set; }
    public int StatusId { get; set; }
    public string StatusName { get; set; } = string.Empty;
    public string AppointmentType { get; set; } = "Clinic";
    public string? ReasonForVisit { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; }

    public AppointmentDto() { }

    public AppointmentDto(
        int id, int patientId, string patientName, int doctorId, string doctorName,
        DateTime slotDateTime, byte durationMinutes, int statusId, string statusName, string? reasonForVisit, string? notes = null)
    {
        Id = id;
        PatientId = patientId;
        PatientName = patientName;
        DoctorId = doctorId;
        DoctorName = doctorName;
        SlotDateTime = slotDateTime;
        DurationMinutes = durationMinutes;
        StatusId = statusId;
        StatusName = statusName;
        ReasonForVisit = reasonForVisit;
        Notes = notes;
    }
}

public record CreateAppointmentDto(
    byte TenantId, int PatientId, int? DoctorId, DateTime SlotDateTime, byte DurationMinutes, string? ReasonForVisit, string? AppointmentType = "Clinic");

public record UpdateAppointmentStatusDto(int StatusId, string? CancelReason = null);
public record RescheduleAppointmentDto(DateTime NewSlotDateTime, byte DurationMinutes = 30);

public record LabTestParameterDto(
    int Id,
    int TestCatalogId,
    string ParameterCode,
    string ParameterName,
    string? Unit,
    decimal? ReferenceLow,
    decimal? ReferenceHigh,
    string? TextReferenceRange = null,
    int DisplayOrder = 1,
    bool HasGenderRanges = false,
    decimal? MaleReferenceLow = null,
    decimal? MaleReferenceHigh = null,
    decimal? FemaleReferenceLow = null,
    decimal? FemaleReferenceHigh = null,
    string? MaleTextReferenceRange = null,
    string? FemaleTextReferenceRange = null);

public record LabTestCatalogDto(
    int Id, string TestCode, string TestName, string? Category, string? SampleType,
    int TurnaroundMinutes, decimal? NormalRangeLow, decimal? NormalRangeHigh, string? Unit, decimal? Price,
    int DisplayOrder = 1, string? TextReferenceRange = null,
    bool HasGenderRanges = false,
    decimal? MaleNormalRangeLow = null,
    decimal? MaleNormalRangeHigh = null,
    decimal? FemaleNormalRangeLow = null,
    decimal? FemaleNormalRangeHigh = null,
    string? MaleTextReferenceRange = null,
    string? FemaleTextReferenceRange = null)
{
    public List<LabTestParameterDto> Parameters { get; init; } = new();
}

public record CreateLabOrderDto(
    byte TenantId, int PatientId, int? EncounterId, int OrderedBy, int Priority, string? ClinicalInfo, int[] TestIds);

public record EnterLabResultDto(
    int OrderItemId, decimal? NumericValue, string? TextValue, int EnteredBy, int SourceType = 1, string? RawMessage = null);

public record ReportExecuteRequest(
    string DataSource,
    List<ReportColumnDto> Columns,
    List<ReportFilterDto>? Filters = null,
    List<ReportSortDto>? Sorts = null,
    int PageNumber = 1,
    int PageSize = 50);

public record ReportColumnDto(string Field, string Alias, bool Visible = true);
public record ReportFilterDto(string Field, string Operator, string Value);
public record ReportSortDto(string Field, string Direction = "ASC");
