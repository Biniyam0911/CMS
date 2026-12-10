using CMS.Application.Billing;
using CMS.Application.Laboratory;
using CMS.Application.Notifications;
using CMS.Application.Pharmacy;
using CMS.Shared.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
public class PharmacyController : ControllerBase
{
    private readonly PharmacyService _pharmacyService;

    public PharmacyController(PharmacyService pharmacyService)
    {
        _pharmacyService = pharmacyService;
    }

    [HttpGet("formulary")]
    public async Task<IActionResult> GetFormulary()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var drugs = await _pharmacyService.GetFormularyAsync(tenantId);
        return Ok(ApiResponse<List<DrugFormularyDto>>.Ok(drugs));
    }

    [HttpPost("formulary")]
    public async Task<IActionResult> CreateFormularyDrug([FromBody] CreateFormularyDrugDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var result = await _pharmacyService.CreateFormularyDrugAsync(tenantId, dto);
        return Ok(ApiResponse<object>.Ok(result, "Medication added successfully to Pharmacy and Services."));
    }

    [HttpGet("prescriptions")]
    public async Task<IActionResult> GetPrescriptions([FromQuery] int? patientId = null, [FromQuery] int limit = 2000)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var prescriptions = await _pharmacyService.GetPrescriptionsAsync(tenantId, patientId, limit);
        return Ok(ApiResponse<List<PrescriptionDto>>.Ok(prescriptions));
    }

    [HttpGet("patient/{patientId:int}")]
    public async Task<IActionResult> GetPatientPrescriptions(int patientId, [FromQuery] int limit = 2000)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var prescriptions = await _pharmacyService.GetPrescriptionsAsync(tenantId, patientId, limit);
        return Ok(ApiResponse<List<PrescriptionDto>>.Ok(prescriptions));
    }

    [HttpPost("restock")]
    public async Task<IActionResult> Restock([FromBody] RestockDrugDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        await _pharmacyService.RestockDrugAsync(tenantId, dto, 1);
        return Ok(ApiResponse<string>.Ok("Drug restocked successfully."));
    }

    [HttpPost("prescriptions")]
    public async Task<IActionResult> CreatePrescription([FromBody] CreatePrescriptionDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var dtoWithTenant = dto with { TenantId = tenantId };
        int prescriptionId = await _pharmacyService.CreatePrescriptionAsync(dtoWithTenant);
        return Ok(ApiResponse<object>.Ok(new { PrescriptionId = prescriptionId }));
    }

    [HttpPut("prescriptions/{id:int}")]
    public async Task<IActionResult> UpdatePrescription(int id, [FromBody] CreatePrescriptionDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var dtoWithTenant = dto with { TenantId = tenantId };
        var (success, error) = await _pharmacyService.UpdatePrescriptionAsync(id, tenantId, dtoWithTenant);
        if (!success)
            return BadRequest(ApiResponse<object>.Fail(error ?? "Unable to update prescription."));
        return Ok(ApiResponse<object>.Ok(new { PrescriptionId = id, Updated = true }));
    }

    [HttpPost("dispense")]
    public async Task<IActionResult> Dispense([FromBody] DispenseDrugDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        await _pharmacyService.DispenseDrugAsync(dto, tenantId);
        return Ok(ApiResponse<string>.Ok("Drug dispensed successfully."));
    }
}

[ApiController]
[Route("api/v1/[controller]")]
public class BillingController : ControllerBase
{
    private readonly BillingService _billingService;

    public BillingController(BillingService billingService)
    {
        _billingService = billingService;
    }

    [HttpGet("stats")]
    public async Task<IActionResult> GetBillingStats([FromQuery] DateTime? fromDate = null, [FromQuery] DateTime? toDate = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var stats = await _billingService.GetBillingStatsAsync(tenantId, fromDate, toDate);
        return Ok(ApiResponse<BillingStatsDto>.Ok(stats));
    }

    [HttpGet("invoices")]
    public async Task<IActionResult> GetInvoices(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        [FromQuery] int? limit = null,
        [FromQuery] int? patientId = null, 
        [FromQuery] DateTime? date = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var start = fromDate ?? date;
        var end = toDate ?? date;
        int effectivePageSize = limit.HasValue && limit.Value > 0 ? limit.Value : Math.Clamp(pageSize, 1, 200);
        int effectivePage = Math.Max(1, page);

        var (invoices, total) = await _billingService.GetPagedInvoicesAsync(tenantId, effectivePage, effectivePageSize, patientId, start, end);
        var meta = new PaginationMeta(total, effectivePage, effectivePageSize, (int)Math.Ceiling((double)total / effectivePageSize));
        return Ok(ApiResponse<List<InvoiceDto>>.Ok(invoices, meta));
    }

    [HttpPost("invoices")]
    public async Task<IActionResult> CreateInvoice([FromBody] CreateInvoiceDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var dtoWithTenant = dto with { TenantId = tenantId };
        int invoiceId = await _billingService.CreateInvoiceAsync(dtoWithTenant);
        return Ok(ApiResponse<object>.Ok(new { InvoiceId = invoiceId }));
    }

    [HttpPost("payments")]
    public async Task<IActionResult> ProcessPayment([FromBody] ProcessPaymentDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var dtoWithTenant = dto with { TenantId = tenantId };
        await _billingService.ProcessPaymentAsync(dtoWithTenant);
        return Ok(ApiResponse<string>.Ok("Payment processed successfully."));
    }

    [HttpPost("invoices/{id}/reimburse")]
    public async Task<IActionResult> ReimburseInvoice(int id)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        bool ok = await _billingService.ReimburseInvoiceAsync(id, tenantId);
        return Ok(ApiResponse<bool>.Ok(ok, "Invoice reimbursed. Status changed to Pending and paid amount reset to 0."));
    }

    [HttpPost("invoices/{id}/verify-telemed-payment")]
    public async Task<IActionResult> VerifyTelemedPayment(int id, [FromServices] CMS.Application.Telemedicine.TelemedService telemedService)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var target = await _billingService.GetInvoiceByIdAsync(id, tenantId);
        if (target != null && target.StatusId != 4)
        {
            await _billingService.ProcessPaymentAsync(new ProcessPaymentDto(
                TenantId: tenantId,
                InvoiceId: id,
                PatientId: target.PatientId,
                Amount: target.TotalAmount - target.PaidAmount,
                PaymentMethod: "2", // Telebirr / CBE Transfer
                ReceivedBy: 1,
                Reference: "Transfer Receipt Verified by Cashier"
            ));
        }
        else
        {
            await telemedService.NotifyPaymentVerifiedAsync(tenantId, id);
        }
        return Ok(ApiResponse<string>.Ok("Transfer receipt verified and confirmed to patient."));
    }

    [HttpGet("insurance/providers")]
    public async Task<IActionResult> GetInsuranceProviders()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var providers = await _billingService.GetInsuranceProvidersAsync(tenantId);
        return Ok(ApiResponse<List<InsuranceProviderDto>>.Ok(providers));
    }

    [HttpGet("insurance/claims")]
    public async Task<IActionResult> GetInsuranceClaims()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var claims = await _billingService.GetInsuranceClaimsAsync(tenantId);
        return Ok(ApiResponse<List<InsuranceClaimDto>>.Ok(claims));
    }

    [HttpPut("insurance/claims/{invoiceId}/status")]
    public async Task<IActionResult> UpdateClaimStatus(int invoiceId, [FromBody] UpdateClaimStatusRequest request)
    {
        bool ok = await _billingService.UpdateClaimStatusAsync(invoiceId, request.StatusId);
        return Ok(ApiResponse<bool>.Ok(ok));
    }
}

public record UpdateClaimStatusRequest(byte StatusId);

[ApiController]
[Route("api/v1/[controller]")]
public class NotificationsController : ControllerBase
{
    private readonly NotificationService _notificationService;

    public NotificationsController(NotificationService notificationService)
    {
        _notificationService = notificationService;
    }

    [HttpPost("enqueue")]
    public async Task<IActionResult> Enqueue([FromBody] EnqueueNotificationDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        var dtoWithTenant = dto with { TenantId = tenantId };
        long id = await _notificationService.EnqueueNotificationAsync(dtoWithTenant);
        return Ok(ApiResponse<object>.Ok(new { NotificationId = id }));
    }

    [HttpGet]
    public async Task<IActionResult> GetNotifications([FromQuery] int? userId = null, [FromQuery] string? role = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        int? resolvedUserId = userId ?? (HttpContext.Items["UserId"] is int uid && uid > 0 ? uid : null);
        var list = await _notificationService.GetNotificationsAsync(tenantId, resolvedUserId, role);
        return Ok(ApiResponse<List<NotificationItemDto>>.Ok(list));
    }

    [HttpPut("{id}/read")]
    public async Task<IActionResult> MarkAsRead(long id)
    {
        bool success = await _notificationService.MarkAsReadAsync(id);
        return Ok(ApiResponse<bool>.Ok(success));
    }

    [HttpPost("mark-all-read")]
    public async Task<IActionResult> MarkAllAsRead([FromQuery] int? userId = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        int? resolvedUserId = userId ?? (HttpContext.Items["UserId"] is int uid && uid > 0 ? uid : null);
        bool success = await _notificationService.MarkAllAsReadAsync(tenantId, resolvedUserId);
        return Ok(ApiResponse<bool>.Ok(success));
    }

    [HttpPost("broadcast")]
    public async Task<IActionResult> Broadcast([FromBody] BroadcastNotificationDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        long id = await _notificationService.BroadcastNotificationAsync(tenantId, dto);
        return Ok(ApiResponse<object>.Ok(new { NotificationId = id }));
    }

    [HttpGet("rules")]
    public async Task<IActionResult> GetRules()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        string? rules = await _notificationService.GetRoleNotificationRulesAsync(tenantId);
        return Ok(ApiResponse<object>.Ok(new { Rules = rules }));
    }

    [HttpPost("rules")]
    [Authorize(Roles = "SuperAdmin,Admin")]
    public async Task<IActionResult> SaveRules([FromBody] UpdateSettingDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.SettingValue))
            return BadRequest(ApiResponse<bool>.Fail("Setting value is required."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        bool success = await _notificationService.SaveRoleNotificationRulesAsync(tenantId, dto.SettingValue);
        return Ok(ApiResponse<bool>.Ok(success));
    }
}
