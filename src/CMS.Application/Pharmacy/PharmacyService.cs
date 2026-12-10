using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;

namespace CMS.Application.Pharmacy;

public class PharmacyService
{
    private readonly IDbConnectionFactory _dbFactory;
    private readonly ICacheService _cache;

    public PharmacyService(IDbConnectionFactory dbFactory, ICacheService cache)
    {
        _dbFactory = dbFactory;
        _cache = cache;
    }

    public async Task<List<DrugFormularyDto>> GetFormularyAsync(byte tenantId)
    {
        var cacheKey = $"tenant:{tenantId}:pharmacy:formulary";
        var cached = await _cache.GetAsync<List<DrugFormularyDto>>(cacheKey);
        if (cached != null) return cached;

        using var conn = _dbFactory.CreateConnection();

        // 1. Ensure any active pharmacy services in dbo.Services have a corresponding entry in dbo.DrugFormulary
        await conn.ExecuteAsync(@"
            INSERT INTO dbo.DrugFormulary (TenantId, GenericName, BrandName, DrugClass, Form, Strength, Unit, StockQuantity, MinStockLevel, CostPrice, SellingPrice, UnitPrice, BatchNumber, ExpiryDate, IsControlled, IsActive, CreatedAt, UpdatedAt)
            SELECT 
                s.TenantId,
                s.Name AS GenericName,
                s.Name AS BrandName,
                COALESCE(s.Department, 'Pharmacy') AS DrugClass,
                CASE 
                    WHEN LOWER(s.Name) LIKE '%cream%' THEN 'Cream'
                    WHEN LOWER(s.Name) LIKE '%ointment%' OR LOWER(s.Name) LIKE '%oint%' THEN 'Ointment'
                    WHEN LOWER(s.Name) LIKE '%lotion%' THEN 'Lotion'
                    WHEN LOWER(s.Name) LIKE '%soap%' OR LOWER(s.Name) LIKE '%bar%' THEN 'Soap'
                    WHEN LOWER(s.Name) LIKE '%gel%' OR LOWER(s.Name) LIKE '%jel%' THEN 'Gel'
                    WHEN LOWER(s.Name) LIKE '%shampoo%' THEN 'Shampoo'
                    WHEN LOWER(s.Name) LIKE '%spray%' OR LOWER(s.Name) LIKE '%spay%' THEN 'Spray'
                    WHEN LOWER(s.Name) LIKE '%capsule%' OR LOWER(s.Name) LIKE '%cap%' THEN 'Capsule'
                    WHEN LOWER(s.Name) LIKE '%syrup%' OR LOWER(s.Name) LIKE '%susp%' THEN 'Syrup'
                    WHEN LOWER(s.Name) LIKE '%inj%' OR LOWER(s.Name) LIKE '%amp%' THEN 'Injection'
                    ELSE 'Tablet'
                END AS Form,
                '' AS Strength,
                'Unit' AS Unit,
                100 AS StockQuantity,
                20 AS MinStockLevel,
                0.00 AS CostPrice,
                s.Price AS SellingPrice,
                s.Price AS UnitPrice,
                'BATCH-2026-A' AS BatchNumber,
                '2028-12-31' AS ExpiryDate,
                0 AS IsControlled,
                1 AS IsActive,
                GETDATE() AS CreatedAt,
                GETDATE() AS UpdatedAt
            FROM dbo.Services s WITH (NOLOCK)
            WHERE s.TenantId = @TenantId AND s.Category = 'Pharmacy' AND s.IsActive = 1
              AND NOT EXISTS (
                  SELECT 1 FROM dbo.DrugFormulary d WITH (NOLOCK)
                  WHERE d.TenantId = s.TenantId AND (d.GenericName = s.Name OR d.BrandName = s.Name)
              );", new { TenantId = tenantId });

        // 2. Fetch the pharmacy formulary items sourced directly from dbo.Services (Category = 'Pharmacy')
        var sql = @"
            SELECT 
                COALESCE(d.Id, s.Id) AS Id,
                s.Id AS ServiceId,
                s.TenantId,
                s.Name AS GenericName,
                COALESCE(d.BrandName, s.Name) AS BrandName,
                s.Code AS DrugCode,
                COALESCE(d.DrugClass, s.Department, 'Pharmacy') AS DrugClass,
                COALESCE(d.Form, 'Tablet') AS Form,
                COALESCE(d.Form, 'Tablet') AS DosageForm,
                COALESCE(d.Strength, '') AS Strength,
                COALESCE(d.Unit, 'Unit') AS Unit,
                COALESCE(d.StockQuantity, 100) AS StockQuantity,
                COALESCE(d.StockQuantity, 100) AS CurrentStock,
                COALESCE(d.MinStockLevel, 20) AS MinStockLevel,
                COALESCE(d.CostPrice, 0.00) AS CostPrice,
                COALESCE(s.Price, d.SellingPrice, d.UnitPrice, 0.00) AS SellingPrice,
                COALESCE(s.Price, d.UnitPrice, d.SellingPrice, 0.00) AS UnitPrice,
                COALESCE(d.BatchNumber, 'BATCH-2026-A') AS BatchNumber,
                COALESCE(d.ExpiryDate, '2028-12-31') AS ExpiryDate,
                COALESCE(d.IsControlled, 0) AS IsControlled,
                s.IsActive
            FROM dbo.Services s WITH (NOLOCK)
            LEFT JOIN dbo.DrugFormulary d WITH (NOLOCK) 
                ON s.TenantId = d.TenantId AND (s.Name = d.GenericName OR s.Name = d.BrandName)
            WHERE s.TenantId = @TenantId AND s.Category = 'Pharmacy' AND s.IsActive = 1
            ORDER BY s.Name ASC";

        var drugs = (await conn.QueryAsync<DrugFormularyDto>(sql, new { TenantId = tenantId })).ToList();
        await _cache.SetAsync(cacheKey, drugs, TimeSpan.FromMinutes(15));
        return drugs;
    }

    public async Task<object> CreateFormularyDrugAsync(byte tenantId, CreateFormularyDrugDto dto)
    {
        using var conn = _dbFactory.CreateConnection();

        // Generate Code (e.g. PH162)
        string code = dto.Code?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(code))
        {
            var maxNum = await conn.ExecuteScalarAsync<int?>(@"
                SELECT MAX(TRY_CAST(SUBSTRING(Code, 3, 10) AS INT))
                FROM dbo.Services WITH (NOLOCK)
                WHERE TenantId = @TenantId AND Category = 'Pharmacy' AND Code LIKE 'PH%'",
                new { TenantId = tenantId }) ?? 161;
            code = $"PH{maxNum + 1}";
        }

        string genericName = dto.GenericName.Trim();
        string brandName = string.IsNullOrWhiteSpace(dto.BrandName) ? genericName : dto.BrandName.Trim();
        string form = string.IsNullOrWhiteSpace(dto.Form) ? "Tablet" : dto.Form.Trim();
        string strength = dto.Strength?.Trim() ?? string.Empty;
        string desc = !string.IsNullOrWhiteSpace(dto.BrandName) ? $"Brand: {brandName} · {form} {strength}".Trim() : $"{form} {strength}".Trim();

        // 1. Insert into dbo.Services (Category = 'Pharmacy')
        var sqlService = @"
            INSERT INTO dbo.Services (TenantId, Code, Name, Category, Department, Price, Taxable, IsActive, Description, CreatedAt, UpdatedAt)
            OUTPUT INSERTED.Id
            VALUES (@TenantId, @Code, @Name, 'Pharmacy', 'Pharmacy', @Price, 0, 1, @Description, GETDATE(), GETDATE());";

        int serviceId = await conn.ExecuteScalarAsync<int>(sqlService, new {
            TenantId = tenantId,
            Code = code,
            Name = genericName,
            Price = dto.SellingPrice,
            Description = desc
        });

        // 2. Insert into dbo.DrugFormulary
        var sqlDrug = @"
            INSERT INTO dbo.DrugFormulary (TenantId, GenericName, BrandName, DrugClass, Form, Strength, Unit, StockQuantity, MinStockLevel, CostPrice, SellingPrice, UnitPrice, BatchNumber, ExpiryDate, IsControlled, IsActive, CreatedAt, UpdatedAt)
            OUTPUT INSERTED.Id
            VALUES (@TenantId, @GenericName, @BrandName, @DrugClass, @Form, @Strength, @Unit, @StockQuantity, @MinStockLevel, @CostPrice, @SellingPrice, @UnitPrice, @BatchNumber, @ExpiryDate, @IsControlled, 1, GETDATE(), GETDATE());";

        int drugId = await conn.ExecuteScalarAsync<int>(sqlDrug, new {
            TenantId = tenantId,
            GenericName = genericName,
            BrandName = brandName,
            DrugClass = string.IsNullOrWhiteSpace(dto.DrugClass) ? "Pharmacy" : dto.DrugClass.Trim(),
            Form = form,
            Strength = strength,
            Unit = form,
            StockQuantity = dto.StockQuantity > 0 ? dto.StockQuantity : 100,
            MinStockLevel = dto.MinStockLevel > 0 ? dto.MinStockLevel : 20,
            CostPrice = dto.CostPrice,
            SellingPrice = dto.SellingPrice,
            UnitPrice = dto.SellingPrice,
            BatchNumber = string.IsNullOrWhiteSpace(dto.BatchNumber) ? "BATCH-2026-A" : dto.BatchNumber.Trim(),
            ExpiryDate = dto.ExpiryDate ?? new DateTime(2028, 12, 31),
            IsControlled = dto.IsControlled
        });

        // 3. Clear relevant caches
        await _cache.RemoveByPrefixAsync($"tenant:{tenantId}:services");
        await _cache.RemoveByPrefixAsync($"tenant:{tenantId}:pharmacy:formulary");

        return new { ServiceId = serviceId, DrugId = drugId, Code = code, GenericName = genericName, BrandName = brandName, Price = dto.SellingPrice };
    }

    public async Task<int> CreatePrescriptionAsync(CreatePrescriptionDto dto)
    {
        using var conn = _dbFactory.CreateConnection();

        // 1. Ensure valid PrescribedBy Doctor ID exists (FK_Prescriptions_Doctor constraint)
        int doctorId = dto.DoctorId.GetValueOrDefault();
        if (doctorId > 0)
        {
            var exists = await conn.ExecuteScalarAsync<int?>(
                "SELECT TOP 1 Id FROM Doctors WHERE Id = @Id", new { Id = doctorId });
            if (!exists.HasValue || exists.Value <= 0) doctorId = 0;
        }
        if (doctorId <= 0)
        {
            doctorId = await conn.ExecuteScalarAsync<int>(@"
                SELECT TOP 1 d.Id 
                FROM Doctors d 
                INNER JOIN Staff s ON d.StaffId = s.Id 
                WHERE s.TenantId = @TenantId 
                ORDER BY d.Id ASC",
                new { dto.TenantId });
            if (doctorId <= 0)
                doctorId = await conn.ExecuteScalarAsync<int>("SELECT TOP 1 Id FROM Doctors ORDER BY Id ASC");
            if (doctorId <= 0) doctorId = 1;
        }

        // 2. Ensure valid EncounterId exists (FK_Prescriptions_Encounters constraint)
        int encounterId = dto.EncounterId.GetValueOrDefault();
        if (encounterId <= 0)
        {
            var openEncId = await conn.ExecuteScalarAsync<int?>(@"
                SELECT TOP 1 Id FROM Encounters 
                WHERE PatientId = @PatientId AND TenantId = @TenantId
                ORDER BY Id DESC",
                new { dto.PatientId, dto.TenantId });

            if (openEncId.HasValue && openEncId.Value > 0)
            {
                encounterId = openEncId.Value;
            }
            else
            {
                // Create a basic encounter record matching Encounters table schema
                // Get a valid UserId for CreatedBy (from the assigned doctor's staff record)
                var createdBy = await conn.ExecuteScalarAsync<int?>(@"
                    SELECT TOP 1 s.UserId 
                    FROM Staff s 
                    INNER JOIN Doctors d ON d.StaffId = s.Id 
                    WHERE d.Id = @DoctorId",
                    new { DoctorId = doctorId }) ?? 1;
                if (createdBy <= 0) createdBy = 1;

                encounterId = await conn.ExecuteScalarAsync<int>(@"
                    INSERT INTO Encounters (TenantId, PatientId, DoctorId, EncounterDate, EncounterTime, IsFinalized, CreatedAt, CreatedBy)
                    OUTPUT INSERTED.Id
                    VALUES (@TenantId, @PatientId, @DoctorId, CAST(GETDATE() AS DATE), CAST(GETDATE() AS TIME), 0, GETDATE(), @CreatedBy)",
                    new { dto.TenantId, dto.PatientId, DoctorId = doctorId, CreatedBy = createdBy });
            }
        }

        // 3. Insert into Prescriptions table
        var sqlHeader = @"
            INSERT INTO Prescriptions (TenantId, EncounterId, PatientId, PrescribedBy, PrescribedAt, IsDispensed, Notes)
            OUTPUT INSERTED.Id
            VALUES (@TenantId, @EncounterId, @PatientId, @PrescribedBy, GETDATE(), 0, 'Prescription issued from EMR');";

        var pId = await conn.ExecuteScalarAsync<int>(sqlHeader, new {
            dto.TenantId,
            EncounterId = encounterId,
            dto.PatientId,
            PrescribedBy = doctorId
        });

        // 4. Insert Prescription Items
        if (dto.Items != null && dto.Items.Count > 0)
        {
            await conn.ExecuteAsync(@"
                IF COL_LENGTH('PrescriptionItems', 'DrugName') IS NULL
                    ALTER TABLE PrescriptionItems ADD DrugName NVARCHAR(255) NULL;");

            var sqlItem = @"
                INSERT INTO PrescriptionItems (PrescriptionId, DrugId, DrugName, Dosage, Frequency, Route, DurationDays, Quantity, Instructions)
                VALUES (@PrescriptionId, @DrugId, @DrugName, @Dosage, @Frequency, @Route, @DurationDays, @Quantity, @Instructions);";

            foreach (var item in dto.Items)
            {
                // Parse duration string into days (e.g., "7 Days" -> 7, "5" -> 5)
                short? durationDays = null;
                if (!string.IsNullOrWhiteSpace(item.Duration))
                {
                    var numStr = new string(item.Duration.Where(char.IsDigit).ToArray());
                    if (short.TryParse(numStr, out var parsedDays) && parsedDays > 0)
                        durationDays = parsedDays;
                }

                // If DrugId is provided, check if it exists in DrugFormulary or map from dbo.Services
                int? validDrugId = null;
                if (item.DrugId.HasValue && item.DrugId.Value > 0)
                {
                    var exists = await conn.ExecuteScalarAsync<int?>(
                        "SELECT TOP 1 Id FROM DrugFormulary WHERE Id = @Id", new { Id = item.DrugId.Value });
                    if (exists.HasValue && exists.Value > 0)
                    {
                        validDrugId = exists.Value;
                    }
                    else
                    {
                        // Check if item.DrugId is a ServiceId from dbo.Services
                        validDrugId = await conn.ExecuteScalarAsync<int?>(@"
                            SELECT TOP 1 d.Id 
                            FROM dbo.Services s WITH (NOLOCK)
                            INNER JOIN dbo.DrugFormulary d WITH (NOLOCK) 
                                ON s.TenantId = d.TenantId AND (s.Name = d.GenericName OR s.Name = d.BrandName)
                            WHERE s.Id = @ServiceId", new { ServiceId = item.DrugId.Value });
                    }
                }
                if (!validDrugId.HasValue && !string.IsNullOrWhiteSpace(item.Instructions))
                {
                    validDrugId = await conn.ExecuteScalarAsync<int?>(@"
                        SELECT TOP 1 Id FROM dbo.DrugFormulary WITH (NOLOCK)
                        WHERE GenericName = @Name OR BrandName = @Name",
                        new { Name = item.Instructions.Trim() });
                }

                await conn.ExecuteAsync(sqlItem, new {
                    PrescriptionId = pId,
                    DrugId = validDrugId,
                    DrugName = string.IsNullOrWhiteSpace(item.DrugName) ? null : item.DrugName.Trim(),
                    Dosage = string.IsNullOrWhiteSpace(item.Dosage) ? null : item.Dosage.Trim(),
                    Frequency = string.IsNullOrWhiteSpace(item.Frequency) ? null : item.Frequency.Trim(),
                    Route = string.IsNullOrWhiteSpace(item.Route) ? null : item.Route.Trim(),
                    DurationDays = durationDays,
                    Quantity = item.Quantity.HasValue && item.Quantity.Value > 0 ? (short)item.Quantity.Value : (short?)null,
                    Instructions = string.IsNullOrWhiteSpace(item.Instructions) ? null : item.Instructions.Trim()
                });
            }
        }

        try
        {
            await conn.ExecuteAsync(@"
                INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, RefId, StatusId, CreatedAt)
                VALUES (@TenantId, NULL, 3, 'New Prescription Issued', 'Prescription #' + CAST(@PrescriptionId AS VARCHAR) + ' issued for patient #' + CAST(@PatientId AS VARCHAR) + '. Ready for pharmacy fulfillment.', 2, 'NewPrescription', 'Pharmacist,Doctor,Admin', @PrescriptionId, 1, GETDATE())",
                new { dto.TenantId, PrescriptionId = pId, dto.PatientId });
        }
        catch { /* non-blocking notification */ }

        return pId;
    }

    public async Task<(bool Success, string? Error)> UpdatePrescriptionAsync(int prescriptionId, byte tenantId, CreatePrescriptionDto dto)
    {
        using var conn = _dbFactory.CreateConnection();
        var existing = await conn.QueryFirstOrDefaultAsync<(int Id, DateTime PrescribedAt)>(@"
            SELECT Id, PrescribedAt
            FROM Prescriptions WITH (NOLOCK)
            WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = prescriptionId, TenantId = tenantId });

        if (existing.Id <= 0)
            return (false, "Prescription not found.");

        if ((DateTime.Now - existing.PrescribedAt).TotalHours > 24)
            return (false, "Prescriptions can only be edited within 24 hours of creation.");

        await conn.ExecuteAsync(@"
            IF COL_LENGTH('PrescriptionItems', 'DrugName') IS NULL
                ALTER TABLE PrescriptionItems ADD DrugName NVARCHAR(255) NULL;
            DELETE FROM PrescriptionItems WHERE PrescriptionId = @PrescriptionId;
            UPDATE Prescriptions SET Notes = 'Prescription updated from EMR' WHERE Id = @PrescriptionId AND TenantId = @TenantId;",
            new { PrescriptionId = prescriptionId, TenantId = tenantId });

        if (dto.Items != null && dto.Items.Count > 0)
        {
            var sqlItem = @"
                INSERT INTO PrescriptionItems (PrescriptionId, DrugId, DrugName, Dosage, Frequency, Route, DurationDays, Quantity, Instructions)
                VALUES (@PrescriptionId, @DrugId, @DrugName, @Dosage, @Frequency, @Route, @DurationDays, @Quantity, @Instructions);";

            foreach (var item in dto.Items)
            {
                short? durationDays = null;
                if (!string.IsNullOrWhiteSpace(item.Duration))
                {
                    var numStr = new string(item.Duration.Where(char.IsDigit).ToArray());
                    if (short.TryParse(numStr, out var parsedDays) && parsedDays > 0)
                        durationDays = parsedDays;
                }

                int? validDrugId = null;
                if (item.DrugId.HasValue && item.DrugId.Value > 0)
                {
                    var exists = await conn.ExecuteScalarAsync<int?>(
                        "SELECT TOP 1 Id FROM DrugFormulary WHERE Id = @Id", new { Id = item.DrugId.Value });
                    if (exists.HasValue && exists.Value > 0)
                        validDrugId = exists.Value;
                }

                await conn.ExecuteAsync(sqlItem, new
                {
                    PrescriptionId = prescriptionId,
                    DrugId = validDrugId,
                    DrugName = string.IsNullOrWhiteSpace(item.DrugName) ? null : item.DrugName.Trim(),
                    Dosage = string.IsNullOrWhiteSpace(item.Dosage) ? null : item.Dosage.Trim(),
                    Frequency = string.IsNullOrWhiteSpace(item.Frequency) ? null : item.Frequency.Trim(),
                    Route = string.IsNullOrWhiteSpace(item.Route) ? null : item.Route.Trim(),
                    DurationDays = durationDays,
                    Quantity = item.Quantity.HasValue && item.Quantity.Value > 0 ? (short)item.Quantity.Value : (short?)null,
                    Instructions = string.IsNullOrWhiteSpace(item.Instructions) ? null : item.Instructions.Trim()
                });
            }
        }

        return (true, null);
    }

    public async Task RestockDrugAsync(byte tenantId, RestockDrugDto dto, int staffId)
    {
        using var conn = _dbFactory.CreateConnection();
        var sqlUpdate = @"
            UPDATE DrugFormulary
            SET StockQuantity = StockQuantity + @QuantityAdded,
                CostPrice = @UnitCostPrice,
                SellingPrice = @UnitSellingPrice,
                BatchNumber = @BatchNumber,
                ExpiryDate = @ExpiryDate
            WHERE TenantId = @TenantId AND Id = @DrugId;";

        await conn.ExecuteAsync(sqlUpdate, new {
            dto.QuantityAdded, dto.UnitCostPrice, dto.UnitSellingPrice,
            dto.BatchNumber, dto.ExpiryDate, TenantId = tenantId, dto.DrugId
        });

        var sqlLog = @"
            INSERT INTO PharmacyRestockLogs (TenantId, DrugId, BatchNumber, QuantityAdded, UnitCostPrice, UnitSellingPrice, ExpiryDate, SupplierName, RestockedBy)
            VALUES (@TenantId, @DrugId, @BatchNumber, @QuantityAdded, @UnitCostPrice, @UnitSellingPrice, @ExpiryDate, @SupplierName, @RestockedBy);";

        await conn.ExecuteAsync(sqlLog, new {
            TenantId = tenantId, dto.DrugId, dto.BatchNumber, dto.QuantityAdded,
            dto.UnitCostPrice, dto.UnitSellingPrice, dto.ExpiryDate, dto.SupplierName, RestockedBy = staffId
        });

        // Also sync price to dbo.Services (Category = 'Pharmacy')
        await conn.ExecuteAsync(@"
            UPDATE dbo.Services
            SET Price = @UnitSellingPrice, UpdatedAt = GETDATE()
            WHERE TenantId = @TenantId AND Category = 'Pharmacy' 
              AND (Name = (SELECT TOP 1 GenericName FROM dbo.DrugFormulary WHERE Id = @DrugId)
                OR Name = (SELECT TOP 1 BrandName FROM dbo.DrugFormulary WHERE Id = @DrugId));",
            new { dto.UnitSellingPrice, TenantId = tenantId, dto.DrugId });

        // Invalidate Redis caches
        await _cache.RemoveAsync($"tenant:{tenantId}:pharmacy:formulary");
        await _cache.RemoveByPrefixAsync($"tenant:{tenantId}:services");
    }

    public async Task<List<PrescriptionDto>> GetPrescriptionsAsync(byte tenantId, int? patientId = null, int limit = 100)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            SELECT TOP (@Limit) pr.Id, pr.TenantId, pr.EncounterId, pr.PatientId,
                   p.FirstName + ' ' + ISNULL(p.MiddleName + ' ', '') + p.LastName AS PatientName,
                   p.MRN,
                   pr.PrescribedBy AS DoctorId,
                   COALESCE(
                       docTable.DoctorName,
                       userDoc.DoctorName,
                       staffDirect.DoctorName,
                       'Attending Doctor'
                   ) AS DoctorName,
                   pr.PrescribedAt,
                   CAST(CASE WHEN pr.IsDispensed = 1 THEN 4 ELSE 1 END AS TINYINT) AS StatusId,
                   pr.IsDispensed,
                   pr.Notes
            FROM Prescriptions pr WITH (NOLOCK)
            JOIN Patients p WITH (NOLOCK) ON p.Id = pr.PatientId
            OUTER APPLY (
                SELECT TOP 1 st.Title + ' ' + st.FirstName + ' ' + st.LastName AS DoctorName
                FROM Doctors d WITH (NOLOCK)
                JOIN Staff st WITH (NOLOCK) ON st.Id = d.StaffId
                WHERE d.Id = pr.PrescribedBy
            ) docTable
            OUTER APPLY (
                SELECT TOP 1 st.Title + ' ' + st.FirstName + ' ' + st.LastName AS DoctorName
                FROM Users u WITH (NOLOCK)
                JOIN Staff st WITH (NOLOCK) ON st.UserId = u.Id
                WHERE u.Id = pr.PrescribedBy
            ) userDoc
            OUTER APPLY (
                SELECT TOP 1 st.Title + ' ' + st.FirstName + ' ' + st.LastName AS DoctorName
                FROM Staff st WITH (NOLOCK)
                WHERE st.Id = pr.PrescribedBy
            ) staffDirect
            WHERE pr.TenantId = @TenantId
              AND (@PatientId IS NULL OR pr.PatientId = @PatientId)
            ORDER BY pr.PrescribedAt DESC";

        var list = (await conn.QueryAsync<dynamic>(sql, new { TenantId = tenantId, PatientId = patientId, Limit = limit })).ToList();
        var result = new List<PrescriptionDto>();

        var pIds = list.Select(p => (int)p.Id).ToList();
        var patientIds = list.Select(p => (int)p.PatientId).Distinct().ToList();
        var itemsByPrescription = new Dictionary<int, List<PrescriptionItemDto>>();
        var paidPrescriptionIds = new HashSet<int>();
        var paidPatientDates = new HashSet<string>();

        if (pIds.Any())
        {
            await conn.ExecuteAsync(@"
                IF COL_LENGTH('PrescriptionItems', 'DrugName') IS NULL
                    ALTER TABLE PrescriptionItems ADD DrugName NVARCHAR(255) NULL;");

            var itemsSql = @"
                SELECT pi.Id, pi.PrescriptionId, pi.DrugId, 
                       COALESCE(
                           NULLIF(pi.DrugName, ''),
                           NULLIF(d.GenericName, ''),
                           NULLIF(d.BrandName, ''),
                           NULLIF(pi.Instructions, ''),
                           'Prescribed Medication'
                       ) AS DrugName,
                       ISNULL(pi.Dosage, '') AS Dosage, 
                       ISNULL(pi.Frequency, '') AS Frequency, 
                       ISNULL(pi.Route, '') AS Route,
                       ISNULL(CASE WHEN pi.DurationDays IS NOT NULL THEN CAST(pi.DurationDays AS VARCHAR) + ' Days' ELSE '' END, '') AS Duration,
                       CAST(pi.Quantity AS INT) AS Quantity, 
                       ISNULL(pi.Instructions, '') AS Instructions
                FROM PrescriptionItems pi WITH (NOLOCK)
                LEFT JOIN DrugFormulary d WITH (NOLOCK) ON d.Id = pi.DrugId
                WHERE pi.PrescriptionId IN @PrescriptionIds";
            var allItems = await conn.QueryAsync<PrescriptionItemDto>(itemsSql, new { PrescriptionIds = pIds });
            itemsByPrescription = allItems.GroupBy(x => x.PrescriptionId).ToDictionary(g => g.Key, g => g.ToList());

            // 1. Check InvoiceItems where RefId matches prescription IDs
            var paidRefSql = @"
                SELECT DISTINCT ii.RefId
                FROM InvoiceItems ii WITH (NOLOCK)
                JOIN Invoices inv WITH (NOLOCK) ON inv.Id = ii.InvoiceId
                WHERE ii.RefId IN @PrescriptionIds
                  AND (inv.StatusId = 4 OR (inv.PaidAmount >= inv.TotalAmount AND inv.TotalAmount > 0))";
            var paidRefs = await conn.QueryAsync<int>(paidRefSql, new { PrescriptionIds = pIds });
            foreach (var r in paidRefs) paidPrescriptionIds.Add(r);

            // 2. Check Paid Invoices for matching patients and dates
            var paidInvSql = @"
                SELECT DISTINCT inv.PatientId, inv.IssueDate
                FROM Invoices inv WITH (NOLOCK)
                WHERE inv.PatientId IN @PatientIds
                  AND (inv.StatusId = 4 OR (inv.PaidAmount >= inv.TotalAmount AND inv.TotalAmount > 0))";
            var paidInvs = await conn.QueryAsync<dynamic>(paidInvSql, new { PatientIds = patientIds });
            foreach (var inv in paidInvs)
            {
                int pid = (int)inv.PatientId;
                if (inv.IssueDate != null)
                {
                    DateTime d = (DateTime)inv.IssueDate;
                    paidPatientDates.Add($"{pid}:{d:yyyy-MM-dd}");
                }
            }
        }

        foreach (var p in list)
        {
            int presId = (int)p.Id;
            int patId = (int)p.PatientId;
            DateTime pDate = (DateTime)p.PrescribedAt;
            bool isDispensed = (p.IsDispensed != null && (bool)p.IsDispensed) || (byte)p.StatusId == 4;
            bool isPaid = isDispensed 
                || paidPrescriptionIds.Contains(presId) 
                || paidPatientDates.Contains($"{patId}:{pDate:yyyy-MM-dd}");

            var items = itemsByPrescription.TryGetValue(presId, out var itms) ? itms : new List<PrescriptionItemDto>();

            result.Add(new PrescriptionDto(
                presId, (byte)p.TenantId, (int)p.EncounterId, patId,
                (string)p.PatientName, (int)(p.DoctorId ?? 1), (string)(p.DoctorName ?? "Attending Doctor"),
                pDate, (byte)p.StatusId, items,
                isPaid, (string?)p.MRN
            ));
        }

        return result;
    }

    public async Task DispenseDrugAsync(DispenseDrugDto dto, byte tenantId = 1)
    {
        using var conn = _dbFactory.CreateConnection();
        var sql = @"
            UPDATE PrescriptionItems SET StatusId = 2 WHERE Id = @ItemId;
            UPDATE DrugFormulary SET StockQuantity = CASE WHEN StockQuantity >= pi.Quantity THEN StockQuantity - pi.Quantity ELSE 0 END
            FROM DrugFormulary d
            JOIN PrescriptionItems pi ON pi.DrugId = d.Id
            WHERE pi.Id = @ItemId;";

        await conn.ExecuteAsync(sql, new { dto.ItemId });

        try
        {
            var lowStock = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                SELECT TOP 1 d.GenericName, d.StockQuantity, d.MinStockLevel
                FROM DrugFormulary d
                JOIN PrescriptionItems pi ON pi.DrugId = d.Id
                WHERE pi.Id = @ItemId AND d.StockQuantity <= d.MinStockLevel",
                new { dto.ItemId });

            if (lowStock != null)
            {
                await conn.ExecuteAsync(@"
                    INSERT INTO Notifications (TenantId, RecipientUserId, Channel, Subject, Body, Priority, NotificationType, RefType, StatusId, CreatedAt)
                    VALUES (@TenantId, NULL, 3, 'Formulary Drug Low Stock: ' + @GenericName, 'Medication ' + @GenericName + ' stock is low (' + CAST(@StockQuantity AS VARCHAR) + ' units remaining). Reorder recommended.', 2, 'MedicationLowStock', 'Pharmacist,Admin', 1, GETDATE())",
                    new { TenantId = tenantId, GenericName = (string)lowStock.GenericName, StockQuantity = (int)lowStock.StockQuantity });
            }
        }
        catch { /* non-blocking notification */ }
    }
}
