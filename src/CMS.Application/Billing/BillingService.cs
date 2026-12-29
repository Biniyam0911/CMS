using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;

namespace CMS.Application.Billing;

/// <summary>
/// Clinic Financial & Billing Service.
/// Manages invoices, itemized billing, VAT/tax calculations, insurance splits, waivers, and receipts.
/// DEVELOPER NOTE:
/// - Invoices calculate dynamic VAT from ClinicSettings ('TaxRate' or 'Tax.DefaultVatPercent').
/// - Supports insurance co-pay percentage calculation (splitting liability between patient & insurer).
/// - If IsFree == true or StatusId == 4, invoice is marked as immediately Paid/Free.
/// </summary>
public class BillingService
{
    private readonly IDbConnectionFactory _dbFactory;
    private readonly IServiceProvider _serviceProvider;

    public BillingService(IDbConnectionFactory dbFactory, IServiceProvider serviceProvider)
    {
        _dbFactory = dbFactory;
        _serviceProvider = serviceProvider;
    }

    public async Task<int> CreateInvoiceAsync(CreateInvoiceDto dto)
    {
        using var conn = _dbFactory.CreateConnection();
        var invoiceNumber = $"INV-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}";
        bool isFree = dto.IsFree == true;
        bool isPaid = dto.StatusId == 4;
        byte initialStatus = (isFree || isPaid) ? (byte)4 : (dto.StatusId ?? (byte)2); // 4 = Paid, 2 = Issued
        decimal subTotal = isFree ? 0 : dto.Items.Sum(i => (i.Quantity * i.UnitPrice) - i.Discount);
        // Dynamic VAT rate from ClinicSettings (TaxRate key, stored as percent e.g. "0" = 0%, "15" = 15%)
        decimal vatRate = 0.0m;
        try
        {
            var vatStr = await conn.ExecuteScalarAsync<string?>(@"
                SELECT TOP 1 SettingValue FROM ClinicSettings 
                WHERE TenantId = @TenantId AND SettingKey = 'TaxRate'",
                new { dto.TenantId });

            if (string.IsNullOrWhiteSpace(vatStr))
            {
                vatStr = await conn.ExecuteScalarAsync<string?>(@"
                    SELECT TOP 1 SettingValue FROM ClinicSettings 
                    WHERE TenantId = @TenantId AND SettingKey = 'Tax.DefaultVatPercent'",
                    new { dto.TenantId });
            }

            if (!string.IsNullOrWhiteSpace(vatStr) && decimal.TryParse(vatStr, out var parsed))
                vatRate = parsed / 100m;
        }
        catch { /* keep default */ }
        decimal tax = isFree ? 0 : Math.Round(subTotal * vatRate, 2);
        decimal total = isFree ? 0 : subTotal + tax;
        decimal paid = isFree ? 0 : (isPaid ? total : 0);

        // Insurance Split Calculations
        decimal coPayPercent = dto.InsuranceCoPayPercent ?? 0;
        decimal insuranceClaim = 0;
        decimal patientPay = total;
        if (dto.InsuranceProviderId.HasValue && dto.InsuranceProviderId.Value > 0 && !isFree)
        {
            if (coPayPercent > 0 && coPayPercent <= 100)
            {
                patientPay = Math.Round(total * (coPayPercent / 100m), 2);
                insuranceClaim = total - patientPay;
            }
            else
            {
                // Default 100% covered if 0 co-pay specified with insurance
                insuranceClaim = total;
                patientPay = 0;
            }
        }

        // Ensure PatientId exists in dbo.Patients to satisfy FK_Invoices_Patients (e.g., walk-in Facial orders)
        int validPatientId = dto.PatientId;
        if (validPatientId <= 0 || await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM dbo.Patients WITH (NOLOCK) WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = validPatientId, dto.TenantId }) == 0)
        {
            validPatientId = await conn.ExecuteScalarAsync<int?>(
                "SELECT TOP 1 Id FROM dbo.Patients WITH (NOLOCK) WHERE TenantId = @TenantId ORDER BY Id ASC",
                new { dto.TenantId }) ?? validPatientId;
        }

        // Verify if EncounterId exists in Encounters table to satisfy FK_Invoices_Encounters
        int? validEncounterId = null;
        if (dto.EncounterId.HasValue && dto.EncounterId.Value > 0)
        {
            var exists = await conn.ExecuteScalarAsync<int>(
                "SELECT COUNT(1) FROM Encounters WHERE Id = @Id AND TenantId = @TenantId",
                new { Id = dto.EncounterId.Value, dto.TenantId });
            if (exists > 0) validEncounterId = dto.EncounterId.Value;
        }

        // Auto-link to patient's today encounter if not explicitly provided
        if (!validEncounterId.HasValue && validPatientId > 0)
        {
            var todayEncId = await conn.ExecuteScalarAsync<int?>(@"
                SELECT TOP 1 Id FROM Encounters 
                WHERE PatientId = @PatientId AND TenantId = @TenantId
                  AND CAST(EncounterDate AS DATE) = CAST(GETDATE() AS DATE)
                ORDER BY Id DESC",
                new { PatientId = validPatientId, dto.TenantId });
            if (todayEncId.HasValue && todayEncId.Value > 0)
            {
                validEncounterId = todayEncId.Value;
            }
        }

        int? validDoctorId = dto.DoctorId;
        if ((!validDoctorId.HasValue || validDoctorId.Value <= 0) && validEncounterId.HasValue)
        {
            validDoctorId = await conn.ExecuteScalarAsync<int?>(
                "SELECT DoctorId FROM Encounters WHERE Id = @Id", new { Id = validEncounterId.Value });
        }
        if ((!validDoctorId.HasValue || validDoctorId.Value <= 0) && validPatientId > 0)
        {
            validDoctorId = await conn.ExecuteScalarAsync<int?>(@"
                SELECT TOP 1 AssignedDoctorId FROM PatientTriage 
                WHERE PatientId = @PatientId AND TenantId = @TenantId AND AssignedDoctorId > 0
                ORDER BY Id DESC", new { PatientId = validPatientId, dto.TenantId });
        }

        var sqlHeader = @"
            INSERT INTO Invoices (TenantId, InvoiceNumber, PatientId, EncounterId, DoctorId, StatusId, IssueDate, SubTotal, TaxAmt, TotalAmount, PaidAmount, DiscountAmt, InsuranceClaim, InsuranceProviderId, InsuranceCoPayPercent, InsuranceClaimAmount, PatientPayAmount, PreAuthCode, ClaimStatusId, Notes, CreatedBy, CreatedAt)
            OUTPUT INSERTED.Id
            VALUES (@TenantId, @InvoiceNumber, @PatientId, @EncounterId, @DoctorId, @InitialStatus, GETDATE(), @SubTotal, @TaxAmt, @TotalAmount, @PaidAmount, 0, @InsuranceClaim, @InsuranceProviderId, @InsuranceCoPayPercent, @InsuranceClaimAmount, @PatientPayAmount, @PreAuthCode, @ClaimStatusId, @Notes, @CreatedBy, GETDATE());";

        int invoiceId = await conn.ExecuteScalarAsync<int>(sqlHeader, new {
            dto.TenantId,
            InvoiceNumber = invoiceNumber,
            PatientId = validPatientId,
            EncounterId = validEncounterId,
            DoctorId = validDoctorId,
            InitialStatus = initialStatus,
            SubTotal = subTotal,
            TaxAmt = tax,
            TotalAmount = total,
            PaidAmount = paid,
            InsuranceClaim = insuranceClaim,
            dto.InsuranceProviderId,
            InsuranceCoPayPercent = coPayPercent,
            InsuranceClaimAmount = insuranceClaim,
            PatientPayAmount = patientPay,
            dto.PreAuthCode,
            ClaimStatusId = (dto.InsuranceProviderId.HasValue && dto.InsuranceProviderId.Value > 0) ? 2 : 1, // 2=Submitted, 1=Draft/N/A
            dto.Notes,
            CreatedBy = dto.CreatedBy > 0 ? dto.CreatedBy : 1
        });

        var sqlItem = @"
            INSERT INTO InvoiceItems (InvoiceId, ItemType, Description, Quantity, UnitPrice, Discount, Total, RefId)
            VALUES (@InvoiceId, @ItemType, @Description, @Quantity, @UnitPrice, @Discount, @Total, @RefId)";

        foreach (var item in dto.Items)
        {
            byte typeByte = 1;
            if (!string.IsNullOrEmpty(item.ItemType))
            {
                var lower = item.ItemType.ToLower();
                if (lower.Contains("consult") || lower == "1") typeByte = 1;
                else if (lower.Contains("lab") || lower == "2") typeByte = 2;
                else if (lower.Contains("proc") || lower == "3") typeByte = 3;
                else if (lower.Contains("pharm") || lower.Contains("rx") || lower.Contains("drug") || lower == "4") typeByte = 4;
            }

            decimal itemUnitPrice = isFree ? 0 : item.UnitPrice;
            decimal itemTotal = isFree ? 0 : (item.Quantity * item.UnitPrice) - item.Discount;
            int? refId = item.RefId;

            // If lab item and no RefId, try to find an open LabOrder for this patient or create one so it shows in worklist!
            if (typeByte == 2 && (!refId.HasValue || refId.Value <= 0))
            {
                var existingOrderId = await conn.ExecuteScalarAsync<int?>(@"
                    SELECT TOP 1 Id FROM LabOrders 
                    WHERE PatientId = @PatientId AND TenantId = @TenantId AND CAST(OrderedAt AS DATE) = CAST(GETDATE() AS DATE)
                    ORDER BY Id DESC",
                    new { dto.PatientId, dto.TenantId });

                if (existingOrderId.HasValue && existingOrderId.Value > 0)
                {
                    refId = existingOrderId.Value;
                }
                else
                {
                    // Resolve a valid DoctorId — FK_LabOrders_Doctors requires a Doctors.Id
                    int labDoctorId = dto.CreatedBy > 0
                        ? (await conn.ExecuteScalarAsync<int?>(
                              "SELECT TOP 1 Id FROM Doctors WHERE Id = @Id", new { Id = dto.CreatedBy }) ?? 0)
                        : 0;
                    if (labDoctorId <= 0)
                        labDoctorId = await conn.ExecuteScalarAsync<int>(
                            "SELECT TOP 1 Id FROM Doctors ORDER BY Id ASC");

                    var newOrderNo = $"LAB-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}";
                    var orderId = await conn.ExecuteScalarAsync<int>(@"
                        INSERT INTO LabOrders (TenantId, OrderNumber, PatientId, EncounterId, OrderedBy, Priority, OrderedAt, ClinicalInfo, StatusId, CreatedAt)
                        OUTPUT INSERTED.Id
                        VALUES (@TenantId, @OrderNumber, @PatientId, @EncounterId, @OrderedBy, 2, GETDATE(), @ClinicalInfo, 1, GETDATE())",
                        new {
                            dto.TenantId,
                            OrderNumber = newOrderNo,
                            dto.PatientId,
                            EncounterId = validEncounterId,
                            OrderedBy = labDoctorId,
                            ClinicalInfo = item.Description
                        });

                    // Try to match an existing LabTestCatalog entry by name/code in the description
                    string keyword = !string.IsNullOrWhiteSpace(item.Description) ? item.Description.Split('(')[0].Trim() : "";
                    var testId = await conn.ExecuteScalarAsync<int?>(@"
                        SELECT TOP 1 Id FROM LabTestCatalog 
                        WHERE TenantId = @TenantId AND IsActive = 1
                          AND (TestName LIKE '%' + @Keyword + '%' OR TestCode LIKE '%' + @Keyword + '%')",
                        new { dto.TenantId, Keyword = keyword });

                    if (!testId.HasValue || testId <= 0)
                        testId = await conn.ExecuteScalarAsync<int>(
                            "SELECT TOP 1 Id FROM LabTestCatalog WHERE TenantId = @TenantId AND IsActive = 1 ORDER BY Id ASC",
                            new { dto.TenantId });

                    await conn.ExecuteAsync(@"
                        INSERT INTO LabOrderItems (OrderId, TestId, StatusId)
                        VALUES (@OrderId, @TestId, 1)",
                        new { OrderId = orderId, TestId = testId });

                    refId = orderId;
                }
            }

            await conn.ExecuteAsync(sqlItem, new {
                InvoiceId = invoiceId,
                ItemType = typeByte,
                Description = item.Description ?? "Clinical Service",
                Quantity = item.Quantity,
                UnitPrice = itemUnitPrice,
                Discount = isFree ? 0 : item.Discount,
                Total = itemTotal,
                RefId = refId
            });
        }

        try
        {
            var notifType = initialStatus == 4 ? "PaymentSettled" : "InvoicePending";
            var notifSub = initialStatus == 4 ? $"Payment Settled: {invoiceNumber} (Br {total:F2})" : $"Invoice Issued: {invoiceNumber} (Br {total:F2})";
            var notifBody = initialStatus == 4 
                ? $"Invoice {invoiceNumber} settled in full for Br {total:F2}. Receipt generated."
                : $"Invoice {invoiceNumber} for Br {total:F2} generated for patient #{dto.PatientId}. Awaiting payment at cashier.";
            
            await conn.ExecuteAsync(@"
                INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, RefId, StatusId, CreatedAt)
                VALUES (@TenantId, NULL, 3, @Subject, @Body, 2, @NotificationType, 'BillingOfficer,Doctor,Admin', @RefId, 1, GETDATE())",
                new { dto.TenantId, Subject = notifSub, Body = notifBody, NotificationType = notifType, RefId = invoiceId });
        }
        catch { /* notification logging non-blocking */ }

        return invoiceId;
    }

    public async Task<BillingStatsDto> GetBillingStatsAsync(byte tenantId, DateTime? fromDate = null, DateTime? toDate = null)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            WITH InvoiceFlags AS (
                SELECT 
                    i.Id,
                    i.TotalAmount,
                    i.PaidAmount,
                    i.StatusId,
                    CASE 
                        WHEN i.TotalAmount = 0 THEN 1
                        WHEN EXISTS (
                            SELECT 1 FROM Payments pm WITH (NOLOCK)
                            WHERE pm.InvoiceId = i.Id 
                              AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                        ) THEN 1
                        ELSE 0
                    END AS IsWaived
                FROM Invoices i WITH (NOLOCK)
                WHERE i.TenantId = @TenantId
                  AND (@FromDate IS NULL OR CAST(i.IssueDate AS DATE) >= CAST(@FromDate AS DATE))
                  AND (@ToDate IS NULL OR CAST(i.IssueDate AS DATE) <= CAST(@ToDate AS DATE))
            )
            SELECT 
                COUNT(1) AS TotalInvoices,
                SUM(CASE WHEN TotalAmount > 0 AND IsWaived = 0 THEN 1 ELSE 0 END) AS BillableInvoices,
                SUM(CASE WHEN IsWaived = 1 THEN 1 ELSE 0 END) AS WaivedInvoices,
                ISNULL(SUM(CASE WHEN TotalAmount > 0 AND IsWaived = 0 THEN TotalAmount ELSE 0 END), 0) AS TotalBilled,
                ISNULL(SUM(CASE WHEN TotalAmount > 0 AND IsWaived = 0 THEN PaidAmount ELSE 0 END), 0) AS PaidRevenue,
                ISNULL(SUM(CASE WHEN TotalAmount > 0 AND TotalAmount > PaidAmount AND IsWaived = 0 THEN TotalAmount - PaidAmount ELSE 0 END), 0) AS PendingReceivables,
                SUM(CASE WHEN StatusId = 4 AND TotalAmount > 0 AND IsWaived = 0 THEN 1 ELSE 0 END) AS PaidCount
            FROM InvoiceFlags";

        var stats = await conn.QueryFirstOrDefaultAsync<BillingStatsDto>(sql, new { TenantId = tenantId, FromDate = fromDate, ToDate = toDate });
        return stats ?? new BillingStatsDto();
    }

    public async Task<(List<InvoiceDto> Items, int TotalCount)> GetPagedInvoicesAsync(
        byte tenantId, int page = 1, int pageSize = 50, int? patientId = null, DateTime? fromDate = null, DateTime? toDate = null)
    {
        using var conn = _dbFactory.CreateConnection();
        int offset = (Math.Max(1, page) - 1) * pageSize;

        var whereClause = @"
            FROM Invoices i WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = i.PatientId
            WHERE i.TenantId = @TenantId
              AND (@PatientId IS NULL OR i.PatientId = @PatientId)
              AND (@FromDate IS NULL OR CAST(i.IssueDate AS DATE) >= CAST(@FromDate AS DATE))
              AND (@ToDate IS NULL OR CAST(i.IssueDate AS DATE) <= CAST(@ToDate AS DATE))";

        var countSql = "SELECT COUNT(*) " + whereClause;

        var dataSql = @"
            SELECT i.Id, i.TenantId, i.InvoiceNumber AS InvoiceNo,
                   i.PatientId,
                   COALESCE(NULLIF(LTRIM(RTRIM(frClient.FacialClientName)), ''), p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName) AS PatientName,
                   i.EncounterId, i.DoctorId,
                   ISNULL(sDoc.FirstName + ' ' + sDoc.LastName, 'Attending Physician') AS DoctorName,
                   i.IssueDate, i.DueDate, i.SubTotal,
                   ISNULL(i.TaxAmt, 0) AS TaxAmount,
                   ISNULL(i.DiscountAmt, 0) AS DiscountAmount,
                   i.TotalAmount,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN 0
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN 0
                       ELSE ISNULL(i.PaidAmount, 0)
                   END AS PaidAmount,
                   i.StatusId,
                   CASE i.StatusId
                       WHEN 1 THEN 'Draft'
                       WHEN 2 THEN 'Issued'
                       WHEN 3 THEN 'PartiallyPaid'
                       WHEN 4 THEN 'Paid'
                       WHEN 5 THEN 'Void'
                       ELSE 'Issued' END AS StatusName,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN CAST(1 AS BIT)
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN CAST(1 AS BIT)
                       ELSE CAST(0 AS BIT)
                   END AS IsWaived,
                   i.InsuranceProviderId,
                   ip.Name AS InsuranceProviderName,
                   ISNULL(i.InsuranceCoPayPercent, 0) AS InsuranceCoPayPercent,
                   ISNULL(i.InsuranceClaimAmount, 0) AS InsuranceClaimAmount,
                   ISNULL(i.PatientPayAmount, i.TotalAmount) AS PatientPayAmount,
                   i.PreAuthCode,
                   ISNULL(i.ClaimStatusId, 1) AS ClaimStatusId,
                   i.FiscalReceiptNo,
                   i.FiscalSignature,
                   i.FiscalQrPayload,
                   i.ReceiptImageUrl,
                   i.Notes
            FROM Invoices i WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = i.PatientId
            OUTER APPLY (
                SELECT TOP 1
                       fr.FirstName + ' ' + ISNULL(fr.MiddleName + ' ', '') + fr.LastName AS FacialClientName
                FROM dbo.FacialRegistrations fr WITH (NOLOCK)
                WHERE fr.TenantId = i.TenantId
                  AND (
                      i.Notes LIKE 'Facial ' + fr.RegistrationNumber + '%'
                      OR (
                          i.Notes IS NULL
                          AND EXISTS (
                              SELECT 1 FROM dbo.InvoiceItems ii WITH (NOLOCK)
                              WHERE ii.InvoiceId = i.Id AND ii.Description = 'Facial: ' + fr.ProcedureType
                          )
                          AND ABS(DATEDIFF(SECOND, fr.CreatedAt, i.CreatedAt)) <= 10
                      )
                  )
                ORDER BY fr.Id DESC
            ) frClient
            LEFT JOIN InsuranceProviders ip WITH (NOLOCK) ON ip.Id = i.InsuranceProviderId
            LEFT JOIN Encounters e WITH (NOLOCK) ON e.Id = i.EncounterId
            LEFT JOIN Doctors d WITH (NOLOCK) ON d.Id = COALESCE(i.DoctorId, e.DoctorId)
            LEFT JOIN Staff sDoc WITH (NOLOCK) ON sDoc.Id = d.StaffId
            WHERE i.TenantId = @TenantId
              AND (@PatientId IS NULL OR i.PatientId = @PatientId)
              AND (@FromDate IS NULL OR CAST(i.IssueDate AS DATE) >= CAST(@FromDate AS DATE))
              AND (@ToDate IS NULL OR CAST(i.IssueDate AS DATE) <= CAST(@ToDate AS DATE))
            ORDER BY i.Id DESC
            OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY";

        var sqlParams = new { TenantId = tenantId, PatientId = patientId, FromDate = fromDate, ToDate = toDate, Offset = offset, PageSize = pageSize };
        int total = await conn.ExecuteScalarAsync<int>(countSql, sqlParams);
        var invoices = (await conn.QueryAsync<InvoiceDto>(dataSql, sqlParams)).ToList();

        // Populate line items in O(N) using lookup dictionary
        var invoiceIds = invoices.Select(x => x.Id).ToList();
        if (invoiceIds.Any())
        {
            var itemSql = @"
                SELECT Id, InvoiceId,
                       CASE ItemType
                           WHEN 1 THEN 'Consultation'
                           WHEN 2 THEN 'Laboratory'
                           WHEN 3 THEN 'Procedure'
                           WHEN 4 THEN 'Pharmacy'
                           WHEN 5 THEN 'Bed'
                           ELSE 'Other' END AS ItemType,
                       RefId AS ReferenceId, Description, CAST(Quantity AS INT) AS Quantity, UnitPrice, Total AS TotalPrice
                FROM InvoiceItems
                WHERE InvoiceId IN @Ids";
            var allItems = (await conn.QueryAsync<InvoiceItemDto>(itemSql, new { Ids = invoiceIds })).ToList();
            var itemLookup = allItems.GroupBy(x => x.InvoiceId).ToDictionary(g => g.Key, g => g.ToList());
            foreach (var inv in invoices)
            {
                if (itemLookup.TryGetValue(inv.Id, out var items)) inv.Items = items;
            }
        }

        return (invoices, total);
    }

    public async Task<List<InvoiceDto>> GetInvoicesAsync(byte tenantId, int limit = 200, int? patientId = null, DateTime? fromDate = null, DateTime? toDate = null)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit) i.Id, i.TenantId, i.InvoiceNumber AS InvoiceNo,
                   i.PatientId,
                   COALESCE(NULLIF(LTRIM(RTRIM(frClient.FacialClientName)), ''), p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName) AS PatientName,
                   i.EncounterId, i.DoctorId,
                   ISNULL(sDoc.FirstName + ' ' + sDoc.LastName, 'Attending Physician') AS DoctorName,
                   i.IssueDate, i.DueDate, i.SubTotal,
                   ISNULL(i.TaxAmt, 0) AS TaxAmount,
                   ISNULL(i.DiscountAmt, 0) AS DiscountAmount,
                   i.TotalAmount,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN 0
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN 0
                       ELSE ISNULL(i.PaidAmount, 0)
                   END AS PaidAmount,
                   i.StatusId,
                   CASE i.StatusId
                       WHEN 1 THEN 'Draft'
                       WHEN 2 THEN 'Issued'
                       WHEN 3 THEN 'PartiallyPaid'
                       WHEN 4 THEN 'Paid'
                       WHEN 5 THEN 'Void'
                       ELSE 'Issued' END AS StatusName,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN CAST(1 AS BIT)
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN CAST(1 AS BIT)
                       ELSE CAST(0 AS BIT)
                   END AS IsWaived,
                   i.InsuranceProviderId,
                   ip.Name AS InsuranceProviderName,
                   ISNULL(i.InsuranceCoPayPercent, 0) AS InsuranceCoPayPercent,
                   ISNULL(i.InsuranceClaimAmount, 0) AS InsuranceClaimAmount,
                   ISNULL(i.PatientPayAmount, i.TotalAmount) AS PatientPayAmount,
                   i.PreAuthCode,
                   ISNULL(i.ClaimStatusId, 1) AS ClaimStatusId,
                   i.FiscalReceiptNo,
                   i.FiscalSignature,
                   i.FiscalQrPayload,
                   i.ReceiptImageUrl,
                   i.Notes
            FROM Invoices i WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = i.PatientId
            OUTER APPLY (
                SELECT TOP 1
                       fr.FirstName + ' ' + ISNULL(fr.MiddleName + ' ', '') + fr.LastName AS FacialClientName
                FROM dbo.FacialRegistrations fr WITH (NOLOCK)
                WHERE fr.TenantId = i.TenantId
                  AND (
                      i.Notes LIKE 'Facial ' + fr.RegistrationNumber + '%'
                      OR (
                          i.Notes IS NULL
                          AND EXISTS (
                              SELECT 1 FROM dbo.InvoiceItems ii WITH (NOLOCK)
                              WHERE ii.InvoiceId = i.Id AND ii.Description = 'Facial: ' + fr.ProcedureType
                          )
                          AND ABS(DATEDIFF(SECOND, fr.CreatedAt, i.CreatedAt)) <= 10
                      )
                  )
                ORDER BY fr.Id DESC
            ) frClient
            LEFT JOIN InsuranceProviders ip WITH (NOLOCK) ON ip.Id = i.InsuranceProviderId
            LEFT JOIN Encounters e WITH (NOLOCK) ON e.Id = i.EncounterId
            LEFT JOIN Doctors d WITH (NOLOCK) ON d.Id = COALESCE(i.DoctorId, e.DoctorId)
            LEFT JOIN Staff sDoc WITH (NOLOCK) ON sDoc.Id = d.StaffId
            WHERE i.TenantId = @TenantId
              AND (@PatientId IS NULL OR i.PatientId = @PatientId)
              AND (@FromDate IS NULL OR CAST(i.IssueDate AS DATE) >= CAST(@FromDate AS DATE))
              AND (@ToDate IS NULL OR CAST(i.IssueDate AS DATE) <= CAST(@ToDate AS DATE))
            ORDER BY i.Id DESC";

        var invoices = (await conn.QueryAsync<InvoiceDto>(sql, new { TenantId = tenantId, Limit = limit, PatientId = patientId, FromDate = fromDate, ToDate = toDate })).ToList();

        // Populate line items in O(N) using lookup dictionary
        var invoiceIds = invoices.Select(x => x.Id).ToList();
        if (invoiceIds.Any())
        {
            var itemSql = @"
                SELECT Id, InvoiceId,
                       CASE ItemType
                           WHEN 1 THEN 'Consultation'
                           WHEN 2 THEN 'Laboratory'
                           WHEN 3 THEN 'Procedure'
                           WHEN 4 THEN 'Pharmacy'
                           ELSE 'Service' END AS ItemType,
                       RefId AS ReferenceId, Description, CAST(Quantity AS INT) AS Quantity, UnitPrice, Total AS TotalPrice
                FROM InvoiceItems
                WHERE InvoiceId IN @InvoiceIds";

            var allItems = (await conn.QueryAsync<InvoiceItemDto>(itemSql, new { InvoiceIds = invoiceIds })).ToList();
            var itemLookup = allItems.ToLookup(it => it.InvoiceId);
            foreach (var inv in invoices)
            {
                inv.Items.AddRange(itemLookup[inv.Id]);
            }
        }

        return invoices;
    }

    public async Task<InvoiceDto?> GetInvoiceByIdAsync(int id, byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT i.Id, i.TenantId, i.InvoiceNumber AS InvoiceNo,
                   i.PatientId,
                   COALESCE(NULLIF(LTRIM(RTRIM(frClient.FacialClientName)), ''), p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName) AS PatientName,
                   i.EncounterId, i.DoctorId,
                   ISNULL(sDoc.FirstName + ' ' + sDoc.LastName, 'Attending Physician') AS DoctorName,
                   i.IssueDate, i.DueDate, i.SubTotal,
                   ISNULL(i.TaxAmt, 0) AS TaxAmount,
                   ISNULL(i.DiscountAmt, 0) AS DiscountAmount,
                   i.TotalAmount,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN 0
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN 0
                       ELSE ISNULL(i.PaidAmount, 0)
                   END AS PaidAmount,
                   i.StatusId,
                   CASE i.StatusId
                       WHEN 1 THEN 'Draft'
                       WHEN 2 THEN 'Issued'
                       WHEN 3 THEN 'PartiallyPaid'
                       WHEN 4 THEN 'Paid'
                       WHEN 5 THEN 'Void'
                       ELSE 'Issued' END AS StatusName,
                   CASE 
                       WHEN i.TotalAmount = 0 THEN CAST(1 AS BIT)
                       WHEN EXISTS (
                           SELECT 1 FROM Payments pm 
                           WHERE pm.InvoiceId = i.Id 
                             AND (pm.PaymentMethod = 4 OR pm.Reference LIKE '%Waiv%' OR pm.Reference LIKE '%Free%')
                       ) THEN CAST(1 AS BIT)
                       ELSE CAST(0 AS BIT)
                   END AS IsWaived,
                   i.InsuranceProviderId,
                   ip.Name AS InsuranceProviderName,
                   ISNULL(i.InsuranceCoPayPercent, 0) AS InsuranceCoPayPercent,
                   ISNULL(i.InsuranceClaimAmount, 0) AS InsuranceClaimAmount,
                   ISNULL(i.PatientPayAmount, i.TotalAmount) AS PatientPayAmount,
                   i.PreAuthCode,
                   ISNULL(i.ClaimStatusId, 1) AS ClaimStatusId,
                   i.FiscalReceiptNo,
                   i.FiscalSignature,
                   i.FiscalQrPayload,
                   i.ReceiptImageUrl,
                   i.Notes
            FROM Invoices i
            JOIN Patients p ON p.Id = i.PatientId
            OUTER APPLY (
                SELECT TOP 1
                       fr.FirstName + ' ' + ISNULL(fr.MiddleName + ' ', '') + fr.LastName AS FacialClientName
                FROM dbo.FacialRegistrations fr WITH (NOLOCK)
                WHERE fr.TenantId = i.TenantId
                  AND (
                      i.Notes LIKE 'Facial ' + fr.RegistrationNumber + '%'
                      OR (
                          i.Notes IS NULL
                          AND EXISTS (
                              SELECT 1 FROM dbo.InvoiceItems ii WITH (NOLOCK)
                              WHERE ii.InvoiceId = i.Id AND ii.Description = 'Facial: ' + fr.ProcedureType
                          )
                          AND ABS(DATEDIFF(SECOND, fr.CreatedAt, i.CreatedAt)) <= 10
                      )
                  )
                ORDER BY fr.Id DESC
            ) frClient
            LEFT JOIN InsuranceProviders ip ON ip.Id = i.InsuranceProviderId
            LEFT JOIN Encounters e WITH (NOLOCK) ON e.Id = i.EncounterId
            LEFT JOIN Doctors d WITH (NOLOCK) ON d.Id = COALESCE(i.DoctorId, e.DoctorId)
            LEFT JOIN Staff sDoc WITH (NOLOCK) ON sDoc.Id = d.StaffId
            WHERE i.Id = @Id AND i.TenantId = @TenantId";

        var inv = await conn.QueryFirstOrDefaultAsync<InvoiceDto>(sql, new { Id = id, TenantId = tenantId });
        if (inv != null)
        {
            var itemSql = @"
                SELECT Id, InvoiceId,
                       CASE ItemType
                           WHEN 1 THEN 'Consultation'
                           WHEN 2 THEN 'Laboratory'
                           WHEN 3 THEN 'Procedure'
                           WHEN 4 THEN 'Pharmacy'
                           ELSE 'Service' END AS ItemType,
                       RefId AS ReferenceId, Description, CAST(Quantity AS INT) AS Quantity, UnitPrice, Total AS TotalPrice
                FROM InvoiceItems
                WHERE InvoiceId = @InvoiceId";
            var items = (await conn.QueryAsync<InvoiceItemDto>(itemSql, new { InvoiceId = id })).ToList();
            inv.Items.AddRange(items);
        }
        return inv;
    }

    public async Task<bool> ReimburseInvoiceAsync(int invoiceId, byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            DECLARE @OriginalPaid DECIMAL(18,2);
            SELECT @OriginalPaid = ISNULL(PaidAmount, 0) FROM Invoices WHERE Id = @InvoiceId AND TenantId = @TenantId;

            UPDATE Invoices
            SET PaidAmount = 0,
                StatusId = 2, -- 2 = Issued (Pending)
                UpdatedAt = GETDATE()
            WHERE Id = @InvoiceId AND TenantId = @TenantId;

            IF @OriginalPaid > 0
            BEGIN
                INSERT INTO Payments (TenantId, InvoiceId, PatientId, Amount, PaymentDate, PaymentMethod, Reference, ReceivedBy)
                SELECT TenantId, Id, PatientId, -@OriginalPaid, GETDATE(), 1, 'Reimbursed / Refunded - Status Reset to Pending', 1
                FROM Invoices WHERE Id = @InvoiceId;
            END

            SELECT 1;";

        await conn.ExecuteScalarAsync<int>(sql, new { InvoiceId = invoiceId, TenantId = tenantId });
        return true;
    }

    public async Task ProcessPaymentAsync(ProcessPaymentDto dto)
    {
        using var conn = _dbFactory.CreateConnection();

        byte methodCode = 1;
        if (byte.TryParse(dto.PaymentMethod, out var parsedByte))
        {
            methodCode = parsedByte;
        }
        else if (Enum.TryParse<CMS.Domain.Enums.PaymentMethod>(dto.PaymentMethod, true, out var parsedEnum))
        {
            methodCode = (byte)parsedEnum;
        }

        bool isWaiver = methodCode == 4 || (dto.Reference != null && dto.Reference.Contains("Waiv", StringComparison.OrdinalIgnoreCase));

        var paymentSql = @"
            INSERT INTO Payments (TenantId, InvoiceId, PatientId, Amount, PaymentDate, PaymentMethod, Reference, ReceivedBy)
            VALUES (@TenantId, @InvoiceId, @PatientId, @Amount, GETDATE(), @PaymentMethod, @Reference, @ReceivedBy);

            UPDATE Invoices
            SET PaidAmount = CASE WHEN @IsWaiver = 1 THEN PaidAmount ELSE PaidAmount + @Amount END,
                StatusId = CASE WHEN @IsWaiver = 1 THEN 4 WHEN (PaidAmount + @Amount) >= TotalAmount THEN 4 ELSE 3 END,
                UpdatedAt = GETDATE()
            WHERE Id = @InvoiceId AND TenantId = @TenantId;

            SELECT StatusId FROM Invoices WHERE Id = @InvoiceId;";

        byte newStatus = await conn.ExecuteScalarAsync<byte>(paymentSql, new
        {
            dto.TenantId,
            dto.InvoiceId,
            dto.PatientId,
            dto.Amount,
            PaymentMethod = methodCode,
            dto.Reference,
            dto.ReceivedBy,
            IsWaiver = isWaiver ? 1 : 0
        });

        // When invoice is marked as Paid (StatusId = 4), verify and notify patient on Telegram if applicable
        if (newStatus == 4)
        {
            try
            {
                var telemedService = _serviceProvider.GetService(typeof(CMS.Application.Telemedicine.TelemedService)) as CMS.Application.Telemedicine.TelemedService;
                if (telemedService != null)
                {
                    await telemedService.NotifyPaymentVerifiedAsync(dto.TenantId, dto.InvoiceId);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[TELEMED PAYMENT NOTIFY ERROR] {ex.Message}");
            }
        }

        try
        {
            await conn.ExecuteAsync(@"
                INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, RefId, StatusId, CreatedAt)
                VALUES (@TenantId, NULL, 3, 'Payment Settled: Invoice #' + CAST(@InvoiceId AS VARCHAR), 'Payment of Br ' + CAST(@Amount AS VARCHAR) + ' collected for patient #' + CAST(@PatientId AS VARCHAR) + ' (Ref: ' + ISNULL(@Reference, 'Cash') + ').', 2, 'PaymentSettled', 'BillingOfficer,Doctor,Admin', @InvoiceId, 1, GETDATE())",
                new { dto.TenantId, dto.InvoiceId, dto.PatientId, dto.Amount, dto.Reference });

            // If invoice contains laboratory tests, notify laboratory staff that fees are settled
            var hasLabItems = await conn.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1) FROM InvoiceItems 
                WHERE InvoiceId = @InvoiceId AND (ItemType = 2 OR Description LIKE '%Lab%' OR Description LIKE '%CBC%' OR Description LIKE '%Test%' OR Description LIKE '%Panel%')",
                new { dto.InvoiceId });

            if (hasLabItems > 0)
            {
                var patName = await conn.QueryFirstOrDefaultAsync<string>(
                    "SELECT FirstName + ' ' + LastName FROM Patients WHERE Id = @PatientId", new { dto.PatientId }) ?? $"Patient #{dto.PatientId}";

                await conn.ExecuteAsync(@"
                    INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, RefId, StatusId, CreatedAt)
                    VALUES (@TenantId, NULL, 3, 'Lab Order Paid: Invoice #' + CAST(@InvoiceId AS VARCHAR), 'Payment cleared for laboratory order for ' + @PatientName + '. Released for specimen collection & processing.', 2, 'LabPaid', 'LabTechnician,Doctor,Nurse,Admin', @InvoiceId, 1, GETDATE())",
                    new { dto.TenantId, dto.InvoiceId, PatientName = patName });
            }
        }
        catch { /* non-blocking notification */ }
    }

    public async Task<List<InsuranceProviderDto>> GetInsuranceProvidersAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT Id, TenantId, Name, Code, ContactPerson, Phone, Email, DefaultCoPayPercent, IsActive
            FROM InsuranceProviders
            WHERE TenantId = @TenantId AND IsActive = 1
            ORDER BY Name ASC";
        return (await conn.QueryAsync<InsuranceProviderDto>(sql, new { TenantId = tenantId })).ToList();
    }

    public async Task<List<InsuranceClaimDto>> GetInsuranceClaimsAsync(byte tenantId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT i.Id AS InvoiceId, i.InvoiceNumber AS InvoiceNo,
                   i.PatientId, p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName AS PatientName,
                   p.MRN,
                   ISNULL(i.InsuranceProviderId, 0) AS InsuranceProviderId,
                   ISNULL(ip.Name, 'Self / Cash') AS ProviderName,
                   ISNULL(ip.Code, 'CASH') AS ProviderCode,
                   p.InsurancePolicyNo AS PolicyNumber,
                   i.PreAuthCode,
                   i.TotalAmount,
                   ISNULL(i.InsuranceCoPayPercent, 0) AS InsuranceCoPayPercent,
                   ISNULL(i.InsuranceClaimAmount, 0) AS InsuranceClaimAmount,
                   ISNULL(i.PatientPayAmount, i.TotalAmount) AS PatientPayAmount,
                   ISNULL(i.ClaimStatusId, 2) AS ClaimStatusId,
                   CASE i.ClaimStatusId
                       WHEN 1 THEN 'Draft'
                       WHEN 2 THEN 'Submitted'
                       WHEN 3 THEN 'Approved'
                       WHEN 4 THEN 'Reimbursed'
                       WHEN 5 THEN 'Rejected'
                       ELSE 'Submitted' END AS ClaimStatus,
                   i.IssueDate
            FROM Invoices i
            JOIN Patients p ON p.Id = i.PatientId
            JOIN InsuranceProviders ip ON ip.Id = i.InsuranceProviderId
            WHERE i.TenantId = @TenantId AND i.InsuranceProviderId IS NOT NULL
            ORDER BY i.Id DESC";
        return (await conn.QueryAsync<InsuranceClaimDto>(sql, new { TenantId = tenantId })).ToList();
    }

    public async Task<bool> UpdateClaimStatusAsync(int invoiceId, byte statusId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = "UPDATE Invoices SET ClaimStatusId = @StatusId, UpdatedAt = GETDATE() WHERE Id = @InvoiceId";
        return await conn.ExecuteAsync(sql, new { InvoiceId = invoiceId, StatusId = statusId }) > 0;
    }
}
