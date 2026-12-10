using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace CMS.Application.Notifications;

public class SmsGatewayService
{
    private readonly IDbConnectionFactory _dbFactory;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<SmsGatewayService> _logger;

    private sealed class AfroMessageSettings
    {
        public bool IsEnabled { get; set; }
        public string ApiToken { get; set; } = "";
        public string IdentifierId { get; set; } = "";
        public string SenderName { get; set; } = "";
        public string CallbackUrl { get; set; } = "";
    }

    public SmsGatewayService(
        IDbConnectionFactory dbFactory,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<SmsGatewayService> logger)
    {
        _dbFactory = dbFactory;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    /// <summary>
    /// Normalizes Ethiopian telephone numbers to E.164 standard (+251...)
    /// </summary>
    public static string NormalizeEthiopianPhone(string phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return "";
        var digitsOnly = Regex.Replace(phone, @"[^\d+]", "");
        if (digitsOnly.StartsWith("+251")) return digitsOnly;
        if (digitsOnly.StartsWith("251")) return "+" + digitsOnly;
        if (digitsOnly.StartsWith("09") || digitsOnly.StartsWith("07"))
        {
            return "+251" + digitsOnly[1..];
        }
        if (digitsOnly.StartsWith("9") || digitsOnly.StartsWith("7"))
        {
            return "+251" + digitsOnly;
        }
        return digitsOnly;
    }

    private async Task<AfroMessageSettings> LoadSettingsAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var row = await conn.QueryFirstOrDefaultAsync<(bool IsEnabled, string? CredentialsJson)?>(@"
            SELECT IsEnabled, CredentialsJson
            FROM IntegrationConfigs
            WHERE TenantId = @TenantId AND ProviderCode = 'AFROMESSAGE';",
            new { TenantId = tenantId });

        if (row.HasValue)
        {
            var settings = new AfroMessageSettings { IsEnabled = row.Value.IsEnabled };
            if (!string.IsNullOrWhiteSpace(row.Value.CredentialsJson))
            {
                try
                {
                    var parsed = JsonSerializer.Deserialize<AfroMessageSettings>(
                        row.Value.CredentialsJson,
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (parsed != null)
                    {
                        settings.ApiToken = parsed.ApiToken ?? "";
                        settings.IdentifierId = parsed.IdentifierId ?? "";
                        settings.SenderName = string.IsNullOrWhiteSpace(parsed.SenderName)
                            ? (_configuration["AfroMessage:SenderName"] ?? "")
                            : parsed.SenderName;
                        settings.CallbackUrl = parsed.CallbackUrl ?? "";
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to parse AFROMESSAGE CredentialsJson for tenant {TenantId}", tenantId);
                }
            }
            if (string.IsNullOrWhiteSpace(settings.SenderName))
            {
                settings.SenderName = _configuration["AfroMessage:SenderName"] ?? "";
            }
            return settings;
        }

        // Fallback to appsettings.json if no DB row exists yet
        string? cfgToken = _configuration["AfroMessage:ApiToken"];
        return new AfroMessageSettings
        {
            IsEnabled = !string.IsNullOrWhiteSpace(cfgToken),
            ApiToken = cfgToken ?? "",
            IdentifierId = _configuration["AfroMessage:IdentifierId"] ?? "",
            SenderName = _configuration["AfroMessage:SenderName"] ?? "",
            CallbackUrl = _configuration["AfroMessage:CallbackUrl"] ?? ""
        };
    }

    public async Task<AfroMessageConfigDto> GetAfroMessageConfigAsync(byte tenantId)
    {
        var settings = await LoadSettingsAsync(tenantId);
        bool hasToken = !string.IsNullOrWhiteSpace(settings.ApiToken);
        string masked = !hasToken
            ? ""
            : settings.ApiToken.Length <= 6
                ? new string('*', settings.ApiToken.Length)
                : $"{settings.ApiToken[..4]}...{settings.ApiToken[^4..]}";

        return new AfroMessageConfigDto
        {
            IsEnabled = settings.IsEnabled,
            HasApiToken = hasToken,
            ApiTokenMasked = masked,
            IdentifierId = settings.IdentifierId,
            SenderName = settings.SenderName,
            CallbackUrl = settings.CallbackUrl
        };
    }

    public async Task SaveAfroMessageConfigAsync(byte tenantId, UpdateAfroMessageConfigDto dto)
    {
        var existing = await LoadSettingsAsync(tenantId);
        string finalToken = string.IsNullOrWhiteSpace(dto.ApiToken)
            ? existing.ApiToken
            : dto.ApiToken.Trim();

        var updated = new AfroMessageSettings
        {
            IsEnabled = dto.IsEnabled,
            ApiToken = finalToken,
            IdentifierId = (dto.IdentifierId ?? "").Trim(),
            SenderName = (dto.SenderName ?? "").Trim(),
            CallbackUrl = (dto.CallbackUrl ?? "").Trim()
        };

        string json = JsonSerializer.Serialize(new
        {
            updated.ApiToken,
            updated.IdentifierId,
            updated.SenderName,
            updated.CallbackUrl
        });

        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            IF EXISTS (SELECT 1 FROM IntegrationConfigs WHERE TenantId = @TenantId AND ProviderCode = 'AFROMESSAGE')
            BEGIN
                UPDATE IntegrationConfigs
                SET IsEnabled = @IsEnabled,
                    IsPrimary = 1,
                    CredentialsJson = @CredentialsJson,
                    HealthStatus = CASE WHEN @IsEnabled = 1 THEN 'Healthy' ELSE 'Unknown' END,
                    ErrorMessage = NULL,
                    UpdatedAt = GETDATE()
                WHERE TenantId = @TenantId AND ProviderCode = 'AFROMESSAGE';
            END
            ELSE
            BEGIN
                INSERT INTO IntegrationConfigs (TenantId, ProviderCode, ProviderType, DisplayName, IsEnabled, IsPrimary, CredentialsJson, HealthStatus, UpdatedAt)
                VALUES (@TenantId, 'AFROMESSAGE', 'SMS', 'AfroMessage SMS Gateway', @IsEnabled, 1, @CredentialsJson, CASE WHEN @IsEnabled = 1 THEN 'Healthy' ELSE 'Unknown' END, GETDATE());
            END";

        await conn.ExecuteAsync(sql, new
        {
            TenantId = tenantId,
            IsEnabled = dto.IsEnabled,
            CredentialsJson = json
        });
    }

    public async Task<SmsAutomationSettingsDto> GetAutomationSettingsAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var json = await conn.QueryFirstOrDefaultAsync<string?>(@"
            SELECT CredentialsJson
            FROM IntegrationConfigs WITH (NOLOCK)
            WHERE TenantId = @TenantId AND ProviderCode = 'SMS_AUTOMATION';",
            new { TenantId = tenantId });

        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<SmsAutomationSettingsDto>(
                    json,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                if (parsed != null) return parsed;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to parse SMS_AUTOMATION settings for tenant {TenantId}", tenantId);
            }
        }

        return new SmsAutomationSettingsDto();
    }

    public async Task SaveAutomationSettingsAsync(byte tenantId, SmsAutomationSettingsDto dto)
    {
        using var conn = _dbFactory.CreateConnection();
        string json = JsonSerializer.Serialize(dto);

        var sql = @"
            IF EXISTS (SELECT 1 FROM IntegrationConfigs WHERE TenantId = @TenantId AND ProviderCode = 'SMS_AUTOMATION')
            BEGIN
                UPDATE IntegrationConfigs
                SET IsEnabled = 1,
                    CredentialsJson = @CredentialsJson,
                    HealthStatus = 'Healthy',
                    UpdatedAt = GETDATE()
                WHERE TenantId = @TenantId AND ProviderCode = 'SMS_AUTOMATION';
            END
            ELSE
            BEGIN
                INSERT INTO IntegrationConfigs (TenantId, ProviderCode, ProviderType, DisplayName, IsEnabled, IsPrimary, CredentialsJson, HealthStatus, UpdatedAt)
                VALUES (@TenantId, 'SMS_AUTOMATION', 'SMS', 'Automated SMS Controls', 1, 0, @CredentialsJson, 'Healthy', GETDATE());
            END";

        await conn.ExecuteAsync(sql, new { TenantId = tenantId, CredentialsJson = json });
    }

    public async Task<bool> IsAutomationTriggerEnabledAsync(byte tenantId, string triggerKey)
    {
        var cfg = await GetAutomationSettingsAsync(tenantId);
        return triggerKey switch
        {
            "PatientRegistration" => cfg.PatientRegistrationEnabled,
            "ClinicAppointment" => cfg.ClinicAppointmentEnabled,
            "FacialAppointment" => cfg.FacialAppointmentEnabled,
            "FacialRegistration" => cfg.FacialRegistrationEnabled,
            _ => true
        };
    }

    public async Task<string> GetAutomationTemplateAsync(byte tenantId, string triggerKey, string defaultTemplate)
    {
        var cfg = await GetAutomationSettingsAsync(tenantId);
        string? custom = triggerKey switch
        {
            "PatientRegistration" => cfg.PatientRegistrationTemplate,
            "ClinicAppointment" => cfg.ClinicAppointmentTemplate,
            "FacialAppointment" => cfg.FacialAppointmentTemplate,
            "FacialRegistration" => cfg.FacialRegistrationTemplate,
            _ => null
        };
        return string.IsNullOrWhiteSpace(custom) ? defaultTemplate : custom;
    }

    public async Task<long> SendSmsAsync(byte tenantId, string recipientPhone, string message, string triggerEvent = "Manual", int? patientId = null)
    {
        string normalized = NormalizeEthiopianPhone(recipientPhone);
        if (string.IsNullOrWhiteSpace(normalized))
            throw new ArgumentException("Recipient phone number is required.");
        if (string.IsNullOrWhiteSpace(message))
            throw new ArgumentException("SMS message body cannot be empty.");

        var settings = await LoadSettingsAsync(tenantId);
        if (!settings.IsEnabled || string.IsNullOrWhiteSpace(settings.ApiToken))
        {
            await InsertOutboxAsync(tenantId, normalized, patientId, message, triggerEvent, "AfroMessage", "Failed", null);
            throw new InvalidOperationException("AfroMessage SMS gateway is not configured or disabled. Please configure your API Token in Integrations.");
        }

        string baseUrl = _configuration["AfroMessage:BaseUrl"] ?? "https://api.afromessage.com/api/send";
        var payload = new Dictionary<string, string>
        {
            ["to"] = normalized,
            ["message"] = message
        };
        if (!string.IsNullOrWhiteSpace(settings.IdentifierId))
            payload["from"] = settings.IdentifierId;
        if (!string.IsNullOrWhiteSpace(settings.SenderName))
            payload["sender"] = settings.SenderName;
        if (!string.IsNullOrWhiteSpace(settings.CallbackUrl))
            payload["callback"] = settings.CallbackUrl;

        string? externalId = null;
        string? errorReason = null;

        try
        {
            var client = _httpClientFactory.CreateClient("AfroMessage");
            using var request = new HttpRequestMessage(HttpMethod.Post, baseUrl);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.ApiToken);
            request.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

            using var response = await client.SendAsync(request);
            string rawBody = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("AfroMessage HTTP error {StatusCode}: {Body}", (int)response.StatusCode, rawBody);
                errorReason = $"HTTP {(int)response.StatusCode}: {Truncate(rawBody, 200)}";
            }
            else
            {
                using var doc = JsonDocument.Parse(rawBody);
                var root = doc.RootElement;
                string? ack = root.TryGetProperty("acknowledge", out var ackEl) ? ackEl.GetString() : null;

                if (!string.Equals(ack, "success", StringComparison.OrdinalIgnoreCase))
                {
                    _logger.LogWarning("AfroMessage rejected SMS to {Phone}. Response: {Body}", normalized, rawBody);
                    errorReason = ExtractAfroMessageError(root) ?? $"AfroMessage returned acknowledge='{ack ?? "unknown"}': {Truncate(rawBody, 200)}";
                }
                else
                {
                    if (root.TryGetProperty("response", out var respEl) && respEl.ValueKind == JsonValueKind.Object)
                    {
                        if (respEl.TryGetProperty("message_id", out var msgIdEl))
                            externalId = msgIdEl.GetString();
                        else if (respEl.TryGetProperty("id", out var idEl))
                            externalId = idEl.ToString();
                    }
                    externalId ??= $"AFRO-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpper()}";
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "AfroMessage HTTP request failed for {Phone}", normalized);
            errorReason = ex.Message;
        }

        if (errorReason != null)
        {
            await InsertOutboxAsync(tenantId, normalized, patientId, message, triggerEvent, "AfroMessage", "Failed", null);
            throw new InvalidOperationException($"AfroMessage SMS failed: {errorReason}");
        }

        long smsId = await InsertOutboxAsync(tenantId, normalized, patientId, message, triggerEvent, "AfroMessage", "Sent", externalId);

        // Also record an in-app audit notification
        try
        {
            using var conn = _dbFactory.CreateConnection();
            await conn.ExecuteAsync(@"
                INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, RefId, StatusId, CreatedAt)
                VALUES (@TenantId, NULL, 2, 'SMS Dispatched', @Body, 3, 'SmsOutbound', 'Receptionist,Admin', @RefId, 1, GETDATE())",
                new { TenantId = tenantId, Body = $"SMS to {normalized}: {message[..Math.Min(60, message.Length)]}...", RefId = smsId });
        }
        catch { /* non-blocking */ }

        return smsId;
    }

    private async Task<long> InsertOutboxAsync(
        byte tenantId, string normalizedPhone, int? patientId, string message,
        string triggerEvent, string gatewayProvider, string status, string? externalId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            INSERT INTO SmsOutbox (TenantId, RecipientPhone, PatientId, Message, TriggerEvent, GatewayProvider, Status, ExternalMessageId, SentAt, CreatedAt)
            VALUES (@TenantId, @RecipientPhone, @PatientId, @Message, @TriggerEvent, @GatewayProvider, @Status, @ExternalMessageId, GETDATE(), GETDATE());
            SELECT SCOPE_IDENTITY();";

        return await conn.ExecuteScalarAsync<long>(sql, new
        {
            TenantId = tenantId,
            RecipientPhone = normalizedPhone,
            PatientId = patientId,
            Message = message,
            TriggerEvent = triggerEvent,
            GatewayProvider = gatewayProvider,
            Status = status,
            ExternalMessageId = externalId
        });
    }

    private static string? ExtractAfroMessageError(JsonElement root)
    {
        if (root.TryGetProperty("response", out var respEl))
        {
            if (respEl.ValueKind == JsonValueKind.Object && respEl.TryGetProperty("errors", out var errorsEl))
                return errorsEl.ToString();
            if (respEl.ValueKind == JsonValueKind.String)
                return respEl.GetString();
        }
        if (root.TryGetProperty("message", out var msgEl))
            return msgEl.GetString();
        return null;
    }

    private static string Truncate(string value, int maxLen) =>
        string.IsNullOrEmpty(value) || value.Length <= maxLen ? value : value[..maxLen];

    public async Task<bool> HandleCallbackAsync(string? messageId, string? status)
    {
        if (string.IsNullOrWhiteSpace(messageId) || string.IsNullOrWhiteSpace(status))
            return false;

        string normalizedStatus = status.Trim().ToLowerInvariant() switch
        {
            "delivered" or "success" or "sent" => "Delivered",
            "failed" or "rejected" or "undelivered" or "expired" => "Failed",
            _ => status.Trim()
        };

        using var conn = _dbFactory.CreateConnection();
        int rows = await conn.ExecuteAsync(@"
            UPDATE SmsOutbox
            SET Status = @Status
            WHERE ExternalMessageId = @MessageId;",
            new { Status = normalizedStatus, MessageId = messageId.Trim() });

        return rows > 0;
    }

    public async Task<List<SmsLogItemDto>> GetSmsLogsAsync(byte tenantId, int limit = 50, int? patientId = null)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit)
                s.Id, s.TenantId, s.RecipientPhone, s.PatientId,
                ISNULL(p.FirstName + ' ' + p.LastName, 'General Recipient') AS PatientName,
                s.Message, s.TriggerEvent, s.GatewayProvider, s.Status,
                s.ExternalMessageId, s.SentAt, s.CreatedAt
            FROM SmsOutbox s
            LEFT JOIN Patients p ON p.Id = s.PatientId
            WHERE s.TenantId = @TenantId
              AND (@PatientId IS NULL OR s.PatientId = @PatientId)
            ORDER BY s.Id DESC";

        var logs = (await conn.QueryAsync<SmsLogItemDto>(sql, new { TenantId = tenantId, Limit = limit, PatientId = patientId })).ToList();
        return logs;
    }

    public async Task<(List<SmsLogItemDto> Items, int TotalCount)> GetPagedSmsLogsAsync(
        byte tenantId, string? q = null, DateTime? date = null, int page = 1, int pageSize = 15)
    {
        using var conn = _dbFactory.CreateConnection();
        int effectivePage = Math.Max(1, page);
        int effectiveSize = Math.Clamp(pageSize, 1, 100);
        int offset = (effectivePage - 1) * effectiveSize;
        string? search = string.IsNullOrWhiteSpace(q) ? null : $"%{q.Trim()}%";

        var where = @"
            FROM SmsOutbox s WITH (NOLOCK)
            LEFT JOIN Patients p WITH (NOLOCK) ON p.Id = s.PatientId
            WHERE s.TenantId = @TenantId
              AND (@Date IS NULL OR CAST(s.CreatedAt AS DATE) = CAST(@Date AS DATE))
              AND (@Search IS NULL OR (
                    s.RecipientPhone LIKE @Search
                 OR s.Message LIKE @Search
                 OR s.TriggerEvent LIKE @Search
                 OR ISNULL(p.FirstName + ' ' + p.LastName, 'General Recipient') LIKE @Search
              ))";

        var countSql = "SELECT COUNT(*) " + where;
        var dataSql = @"
            SELECT s.Id, s.TenantId, s.RecipientPhone, s.PatientId,
                   ISNULL(p.FirstName + ' ' + p.LastName, 'General Recipient') AS PatientName,
                   s.Message, s.TriggerEvent, s.GatewayProvider, s.Status,
                   s.ExternalMessageId, s.SentAt, s.CreatedAt " + where + @"
            ORDER BY s.Id DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY";

        var p = new { TenantId = tenantId, Date = date, Search = search, Offset = offset, PageSize = effectiveSize };
        int total = await conn.ExecuteScalarAsync<int>(countSql, p);
        var items = (await conn.QueryAsync<SmsLogItemDto>(dataSql, p)).ToList();
        return (items, total);
    }

    public async Task<bool> TriggerAppointmentReminderAsync(byte tenantId, int appointmentId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT a.Id, a.SlotDateTime, a.ReasonForVisit,
                   p.Id AS PatientId,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone AS Phone,
                   doc.Id AS DoctorId,
                   ISNULL(NULLIF(docSt.Title, '') + ' ', 'Dr. ') + docSt.FirstName + ' ' + ISNULL(docSt.MiddleName + ' ', '') + docSt.LastName AS DoctorName
            FROM Appointments a WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
            LEFT JOIN Doctors doc WITH (NOLOCK) ON doc.Id = a.DoctorId
            LEFT JOIN Staff docSt WITH (NOLOCK) ON docSt.Id = doc.StaffId
            WHERE a.Id = @AppointmentId AND a.TenantId = @TenantId";

        var appt = await conn.QueryFirstOrDefaultAsync<dynamic>(sql, new { AppointmentId = appointmentId, TenantId = tenantId });
        if (appt == null) return false;

        string phone = appt.Phone != null ? (string)appt.Phone : "";
        if (string.IsNullOrWhiteSpace(phone)) return false;

        string patientName = appt.PatientName != null ? (string)appt.PatientName : "Valued Patient";
        string docName = appt.DoctorName != null ? (string)appt.DoctorName : "Attending Specialist";
        string reason = appt.ReasonForVisit != null && !string.IsNullOrWhiteSpace((string)appt.ReasonForVisit)
            ? ((string)appt.ReasonForVisit).Trim()
            : "Consultation";
        DateTime slotTime = (DateTime)appt.SlotDateTime;

        string msg =
            $"Hello {patientName},\n" +
            $"Reminder from Huderma Dermatology & Aesthetic Clinic:\n" +
            $"Your appointment is coming up soon.\n" +
            $"Date: {slotTime:MMM dd, yyyy}\n" +
            $"Time: {slotTime:hh:mm tt}\n" +
            $"Doctor/Specialist: {docName}\n" +
            $"Reason For Visit: {reason}\n" +
            $"Please arrive 10-15 minutes early.\n" +
            $"Huderma – LOVE YOUR SKIN";

        await SendSmsAsync(tenantId, phone, msg, "AppointmentReminder", (int)appt.PatientId);

        await conn.ExecuteAsync("UPDATE Appointments SET ReminderSent = 1 WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = appointmentId, TenantId = tenantId });
        return true;
    }

    public async Task<int> SendAllScheduledAppointmentRemindersAsync(CancellationToken ct = default)
    {
        using var conn = _dbFactory.CreateConnection();

        // Ensure tracking columns exist on Appointments for day-before and same-day reminders
        await conn.ExecuteAsync(@"
            IF COL_LENGTH('Appointments', 'DayBeforeReminderSent') IS NULL
                ALTER TABLE Appointments ADD DayBeforeReminderSent BIT NOT NULL CONSTRAINT DF_Appointments_DayBeforeReminderSent DEFAULT 0;
            IF COL_LENGTH('Appointments', 'SameDayReminderSent') IS NULL
                ALTER TABLE Appointments ADD SameDayReminderSent BIT NOT NULL CONSTRAINT DF_Appointments_SameDayReminderSent DEFAULT 0;");

        int totalSent = 0;

        // 1. One Day Before Reminder
        totalSent += await DispatchReminderBatchAsync(
            conn,
            "ISNULL(a.DayBeforeReminderSent, 0) = 0 AND CAST(a.SlotDateTime AS DATE) = CAST(DATEADD(DAY, 1, GETDATE()) AS DATE)",
            "DayBeforeReminderSent",
            "AppointmentReminderDayBefore",
            (patientName, _, reason, slotTime) =>
                $"Huderma Dermatology & Aesthetic Clinic\n" +
                $"APPOINTMENT AND TREATMENT REMINDERS\n" +
                $"Hello {patientName},\n" +
                $"This is a friendly reminder from Huderma Dermatology & Aesthetic Clinic regarding your upcoming appointment.\n" +
                $"Your Appointment:\n" +
                $"Reson for Visit: {reason}\n" +
                $"Date: {slotTime:MMM dd, yyyy}\n" +
                $"Time: {slotTime:hh:mm tt}\n" +
                $"We look forward to seeing you tomorrow!\n" +
                $"If you need to reschedule, please contact us in advance.\n" +
                $"Thank you for choosing Huderma!",
            ct);

        // 2. Same-Day Reminder (8:00 AM onwards)
        totalSent += await DispatchReminderBatchAsync(
            conn,
            "ISNULL(a.SameDayReminderSent, 0) = 0 AND CAST(a.SlotDateTime AS DATE) = CAST(GETDATE() AS DATE) AND DATEPART(HOUR, GETDATE()) >= 8 AND a.SlotDateTime > GETDATE()",
            "SameDayReminderSent",
            "AppointmentReminderSameDay",
            (patientName, _, reason, slotTime) =>
                $"Hello {patientName},\n" +
                $"Today is your appointment day at Huderma Dermatology & Aesthetic Clinic!\n" +
                $"This is a reminder of your scheduled treatment:\n" +
                $"Reson for Visit: {reason}\n" +
                $"Time: {slotTime:hh:mm tt}\n" +
                $"We look forward to welcoming you!\n" +
                $"Thank you for choosing Huderma.",
            ct);

        return totalSent;
    }

    private async Task<int> DispatchReminderBatchAsync(
        System.Data.IDbConnection conn,
        string dateFilterSql,
        string flagColumn,
        string triggerEvent,
        Func<string, string, string, DateTime, string> buildMessage,
        CancellationToken ct)
    {
        var sql = $@"
            SELECT a.Id, a.TenantId, a.SlotDateTime, a.ReasonForVisit,
                   p.Id AS PatientId,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone AS Phone,
                   ISNULL(NULLIF(docSt.Title, '') + ' ', 'Dr. ') + docSt.FirstName + ' ' + ISNULL(docSt.MiddleName + ' ', '') + docSt.LastName AS DoctorName
            FROM Appointments a WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = a.PatientId
            LEFT JOIN Doctors doc WITH (NOLOCK) ON doc.Id = a.DoctorId
            LEFT JOIN Staff docSt WITH (NOLOCK) ON docSt.Id = doc.StaffId
            WHERE a.StatusId IN (1, 2)
              AND p.PrimaryPhone IS NOT NULL
              AND LTRIM(RTRIM(p.PrimaryPhone)) <> ''
              AND ({dateFilterSql})";

        var upcoming = (await conn.QueryAsync<dynamic>(sql)).ToList();
        int sentCount = 0;

        foreach (var appt in upcoming)
        {
            if (ct.IsCancellationRequested) break;

            int appointmentId = (int)appt.Id;
            byte tenantId = Convert.ToByte(appt.TenantId);
            int patientId = (int)appt.PatientId;
            string phone = (string)appt.Phone;
            string patientName = appt.PatientName != null ? (string)appt.PatientName : "Valued Patient";
            string docName = appt.DoctorName != null ? (string)appt.DoctorName : "Attending Specialist";
            string reason = appt.ReasonForVisit != null && !string.IsNullOrWhiteSpace((string)appt.ReasonForVisit)
                ? ((string)appt.ReasonForVisit).Trim()
                : "Consultation";
            DateTime slotTime = (DateTime)appt.SlotDateTime;

            try
            {
                string msg = buildMessage(patientName, docName, reason, slotTime);
                await SendSmsAsync(tenantId, phone, msg, triggerEvent, patientId);
                await conn.ExecuteAsync(
                    $"UPDATE Appointments SET {flagColumn} = 1 WHERE Id = @Id AND TenantId = @TenantId",
                    new { Id = appointmentId, TenantId = tenantId });
                sentCount++;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to send {TriggerEvent} SMS for appointment {AppointmentId}", triggerEvent, appointmentId);
            }
        }

        return sentCount;
    }

    public async Task<List<SmsAudiencePatientDto>> GetFrequentVisitorPatientsAsync(byte tenantId, int greaterThanVisits = 10, int limit = 100)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit)
                   p.Id AS PatientId,
                   ISNULL(p.MRN, '') AS MRN,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone,
                   COUNT(e.Id) AS VisitCount
            FROM Patients p WITH (NOLOCK)
            JOIN Encounters e WITH (NOLOCK) ON e.PatientId = p.Id AND e.TenantId = p.TenantId
            WHERE p.TenantId = @TenantId
              AND ISNULL(p.IsActive, 1) = 1
              AND p.PrimaryPhone IS NOT NULL
              AND LTRIM(RTRIM(p.PrimaryPhone)) <> ''
            GROUP BY p.Id, p.MRN, p.FirstName, p.MiddleName, p.LastName, p.PrimaryPhone
            HAVING COUNT(e.Id) > @GreaterThanVisits
            ORDER BY COUNT(e.Id) DESC, p.Id DESC";

        var rows = await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId, GreaterThanVisits = Math.Max(0, greaterThanVisits), Limit = Math.Clamp(limit, 1, 100000) });
        return rows.Select(r => new SmsAudiencePatientDto
        {
            PatientId = (int)r.PatientId,
            MRN = (string)r.MRN,
            PatientName = (string)r.PatientName,
            PrimaryPhone = (string)r.PrimaryPhone,
            MetricValue = Convert.ToDecimal(r.VisitCount),
            MetricLabel = $"{r.VisitCount} visits"
        }).ToList();
    }

    public async Task<List<SmsAudiencePatientDto>> GetTopPayingPatientsAsync(byte tenantId, int limit = 100)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit)
                   p.Id AS PatientId,
                   ISNULL(p.MRN, '') AS MRN,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone,
                   SUM(ISNULL(i.PaidAmount, 0)) AS TotalPaid
            FROM Patients p WITH (NOLOCK)
            JOIN Invoices i WITH (NOLOCK) ON i.PatientId = p.Id AND i.TenantId = p.TenantId
            WHERE p.TenantId = @TenantId
              AND i.StatusId <> 5
              AND ISNULL(p.IsActive, 1) = 1
              AND p.PrimaryPhone IS NOT NULL
              AND LTRIM(RTRIM(p.PrimaryPhone)) <> ''
            GROUP BY p.Id, p.MRN, p.FirstName, p.MiddleName, p.LastName, p.PrimaryPhone
            HAVING SUM(ISNULL(i.PaidAmount, 0)) > 0
            ORDER BY SUM(ISNULL(i.PaidAmount, 0)) DESC, p.Id DESC";

        var rows = await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId, Limit = Math.Clamp(limit, 1, 100000) });
        return rows.Select(r =>
        {
            decimal paid = Convert.ToDecimal(r.TotalPaid);
            return new SmsAudiencePatientDto
            {
                PatientId = (int)r.PatientId,
                MRN = (string)r.MRN,
                PatientName = (string)r.PatientName,
                PrimaryPhone = (string)r.PrimaryPhone,
                MetricValue = paid,
                MetricLabel = $"Br {paid:N2} paid"
            };
        }).ToList();
    }

    public async Task<List<SmsAudiencePatientDto>> GetAllCustomersAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT p.Id AS PatientId,
                   ISNULL(p.MRN, '') AS MRN,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone
            FROM Patients p WITH (NOLOCK)
            WHERE p.TenantId = @TenantId
              AND ISNULL(p.IsActive, 1) = 1
              AND p.PrimaryPhone IS NOT NULL
              AND LTRIM(RTRIM(p.PrimaryPhone)) <> ''
            ORDER BY p.Id DESC";

        var rows = await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId });
        return rows.Select(r => new SmsAudiencePatientDto
        {
            PatientId = (int)r.PatientId,
            MRN = (string)r.MRN,
            PatientName = (string)r.PatientName,
            PrimaryPhone = (string)r.PrimaryPhone,
            MetricValue = 0,
            MetricLabel = "All Customers"
        }).ToList();
    }

    public async Task<List<SmsAudiencePatientDto>> GetLastPatientsAsync(byte tenantId, int limit = 50)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit)
                   p.Id AS PatientId,
                   ISNULL(p.MRN, '') AS MRN,
                   LTRIM(RTRIM(p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName)) AS PatientName,
                   p.PrimaryPhone,
                   (SELECT MAX(e.EncounterDate)
                    FROM Encounters e WITH (NOLOCK)
                    WHERE e.PatientId = p.Id AND e.TenantId = p.TenantId) AS LastVisitDate
            FROM Patients p WITH (NOLOCK)
            WHERE p.TenantId = @TenantId
              AND ISNULL(p.IsActive, 1) = 1
              AND p.PrimaryPhone IS NOT NULL
              AND LTRIM(RTRIM(p.PrimaryPhone)) <> ''
            ORDER BY p.Id DESC";

        var rows = await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId, Limit = Math.Clamp(limit, 1, 100000) });
        return rows.Select(r =>
        {
            string label = r.LastVisitDate != null
                ? $"Last visit: {((DateTime)r.LastVisitDate):MMM dd, yyyy}"
                : "No visits yet";
            return new SmsAudiencePatientDto
            {
                PatientId = (int)r.PatientId,
                MRN = (string)r.MRN,
                PatientName = (string)r.PatientName,
                PrimaryPhone = (string)r.PrimaryPhone,
                MetricValue = 0,
                MetricLabel = label
            };
        }).ToList();
    }

    public async Task<List<SmsAudiencePatientDto>> GetFacialCustomersAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT MAX(Id) AS LatestId,
                   MAX(RegistrationNumber) AS RegNo,
                   MAX(FullName) AS ClientName,
                   LTRIM(RTRIM(Mobile)) AS Mobile,
                   COUNT(1) AS VisitCount
            FROM dbo.FacialRegistrations WITH (NOLOCK)
            WHERE TenantId = @TenantId
              AND Mobile IS NOT NULL
              AND LTRIM(RTRIM(Mobile)) <> ''
            GROUP BY LTRIM(RTRIM(Mobile))
            ORDER BY MAX(Id) DESC";

        var rows = await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId });
        return rows.Select(r => new SmsAudiencePatientDto
        {
            PatientId = 0,
            MRN = (string)(r.RegNo ?? ""),
            PatientName = (string)(r.ClientName ?? "Facial Client"),
            PrimaryPhone = (string)r.Mobile,
            MetricValue = Convert.ToDecimal(r.VisitCount),
            MetricLabel = $"{r.VisitCount} facial visit(s)"
        }).ToList();
    }

    public async Task<BulkSmsResultDto> SendBulkSmsAsync(byte tenantId, SendBulkSmsDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Message))
            throw new ArgumentException("SMS message body cannot be empty.");
        if (dto.Recipients == null || dto.Recipients.Count == 0)
            throw new ArgumentException("At least one recipient phone number is required.");

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var uniqueRecipients = new List<BulkSmsRecipientItem>();
        foreach (var r in dto.Recipients)
        {
            string norm = NormalizeEthiopianPhone(r.Phone ?? "");
            if (string.IsNullOrWhiteSpace(norm) || !seen.Add(norm)) continue;
            uniqueRecipients.Add(new BulkSmsRecipientItem { Phone = norm, PatientId = r.PatientId });
        }

        if (uniqueRecipients.Count == 0)
            throw new ArgumentException("No valid phone numbers were provided.");

        var result = new BulkSmsResultDto { Total = uniqueRecipients.Count };
        string trigger = string.IsNullOrWhiteSpace(dto.TriggerEvent) ? "ManualBulk" : dto.TriggerEvent.Trim();

        foreach (var recipient in uniqueRecipients)
        {
            try
            {
                await SendSmsAsync(tenantId, recipient.Phone, dto.Message, trigger, recipient.PatientId);
                result.SentCount++;
            }
            catch (Exception ex)
            {
                result.FailedCount++;
                result.Failures.Add(new BulkSmsFailureDto { Phone = recipient.Phone, Error = ex.Message });
            }
        }

        return result;
    }
}

public class SmsAudiencePatientDto
{
    public int PatientId { get; set; }
    public string MRN { get; set; } = "";
    public string PatientName { get; set; } = "";
    public string PrimaryPhone { get; set; } = "";
    public decimal MetricValue { get; set; }
    public string MetricLabel { get; set; } = "";
}

public class BulkSmsRecipientItem
{
    public string Phone { get; set; } = "";
    public int? PatientId { get; set; }
}

public class SendBulkSmsDto
{
    public string Message { get; set; } = "";
    public string TriggerEvent { get; set; } = "ManualBulk";
    public List<BulkSmsRecipientItem> Recipients { get; set; } = new();
}

public class BulkSmsFailureDto
{
    public string Phone { get; set; } = "";
    public string Error { get; set; } = "";
}

public class BulkSmsResultDto
{
    public int Total { get; set; }
    public int SentCount { get; set; }
    public int FailedCount { get; set; }
    public List<BulkSmsFailureDto> Failures { get; set; } = new();
}

public class SmsAutomationSettingsDto
{
    public bool PatientRegistrationEnabled { get; set; } = true;
    public bool ClinicAppointmentEnabled { get; set; } = true;
    public bool FacialAppointmentEnabled { get; set; } = true;
    public bool FacialRegistrationEnabled { get; set; } = true;
    public string? PatientRegistrationTemplate { get; set; }
    public string? ClinicAppointmentTemplate { get; set; }
    public string? FacialAppointmentTemplate { get; set; }
    public string? FacialRegistrationTemplate { get; set; }
}
