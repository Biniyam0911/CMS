using System.Diagnostics;
using CMS.Domain.Interfaces;
using CMS.Shared.DTOs;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
[Authorize]
public class CosmeticsController : ControllerBase
{
    private readonly IDbConnectionFactory _dbFactory;

    public CosmeticsController(IDbConnectionFactory dbFactory)
    {
        _dbFactory = dbFactory;
    }

    private async Task<bool> HasCosmeticsPermissionAsync(System.Data.IDbConnection conn, byte tenantId, string permissionKey)
    {
        var userRoles = User.FindAll(System.Security.Claims.ClaimTypes.Role)
            .Select(c => c.Value)
            .Concat(User.FindAll("role").Select(c => c.Value))
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        if (userRoles.Any(r => r.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) || r.Equals("Admin", StringComparison.OrdinalIgnoreCase)))
            return true;

        try
        {
            var json = await conn.ExecuteScalarAsync<string?>(@"
                SELECT TOP 1 SettingValue
                FROM dbo.ClinicSettings WITH (NOLOCK)
                WHERE TenantId = @TenantId AND SettingKey = 'RolePermissions'",
                new { TenantId = tenantId });

            if (!string.IsNullOrWhiteSpace(json))
            {
                var map = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, List<string>>>(json);
                if (map != null)
                {
                    foreach (var role in userRoles)
                    {
                        var kv = map.FirstOrDefault(x => x.Key.Equals(role, StringComparison.OrdinalIgnoreCase));
                        if (kv.Value != null && kv.Value.Contains(permissionKey, StringComparer.OrdinalIgnoreCase))
                            return true;
                    }
                }
            }
        }
        catch { /* fallback to Admin-only */ }

        return false;
    }

    private static async Task EnsureCosmeticsStockLedgerTableAsync(System.Data.IDbConnection conn, System.Data.IDbTransaction? trans = null)
    {
        await conn.ExecuteAsync(@"
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'CosmeticsStockLedger' AND schema_id = SCHEMA_ID('dbo'))
            BEGIN
                CREATE TABLE dbo.CosmeticsStockLedger (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    TenantId TINYINT NOT NULL DEFAULT 1,
                    ItemId INT NOT NULL,
                    ItemCode NVARCHAR(64) NOT NULL,
                    ItemDescription NVARCHAR(255) NOT NULL,
                    TransactionType NVARCHAR(32) NOT NULL,
                    ReferenceNo NVARCHAR(64) NULL,
                    QuantityChange DECIMAL(18,2) NOT NULL,
                    BalanceAfter DECIMAL(18,2) NOT NULL,
                    UnitCost DECIMAL(18,2) NOT NULL DEFAULT 0,
                    SellingUnitPrice DECIMAL(18,2) NOT NULL DEFAULT 0,
                    Notes NVARCHAR(500) NULL,
                    CreatedByName NVARCHAR(128) NULL,
                    CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
                );
                CREATE INDEX IX_CosmeticsStockLedger_Tenant_Item ON dbo.CosmeticsStockLedger (TenantId, ItemId, CreatedAt DESC);
            END", transaction: trans);
    }

    private static async Task<string> GetNextLedgerRefNoAsync(
        System.Data.IDbConnection conn,
        byte tenantId,
        string prefix,
        System.Data.IDbTransaction? trans = null)
    {
        var existingRefs = await conn.QueryAsync<string>(@"
            SELECT ReferenceNo
            FROM dbo.CosmeticsStockLedger WITH (NOLOCK)
            WHERE TenantId = @TenantId AND ReferenceNo LIKE @Pattern",
            new { TenantId = tenantId, Pattern = prefix + "%" },
            transaction: trans);

        int maxNum = 0;
        foreach (var r in existingRefs)
        {
            if (string.IsNullOrWhiteSpace(r) || !r.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                continue;
            var suffix = r.Substring(prefix.Length);
            if (suffix.Length <= 7 && int.TryParse(suffix, out int parsed) && parsed > maxNum)
                maxNum = parsed;
        }

        return $"{prefix}{(maxNum + 1):D4}";
    }

    private static async Task InsertLedgerAsync(
        System.Data.IDbConnection conn,
        byte tenantId,
        int itemId,
        string itemCode,
        string itemDescription,
        string transactionType,
        string? referenceNo,
        decimal quantityChange,
        decimal balanceAfter,
        decimal unitCost,
        decimal sellingUnitPrice,
        string? notes,
        string createdByName,
        System.Data.IDbTransaction? trans = null)
    {
        await conn.ExecuteAsync(@"
            INSERT INTO dbo.CosmeticsStockLedger (
                TenantId, ItemId, ItemCode, ItemDescription, TransactionType,
                ReferenceNo, QuantityChange, BalanceAfter, UnitCost, SellingUnitPrice,
                Notes, CreatedByName, CreatedAt
            ) VALUES (
                @TenantId, @ItemId, @ItemCode, @ItemDescription, @TransactionType,
                @ReferenceNo, @QuantityChange, @BalanceAfter, @UnitCost, @SellingUnitPrice,
                @Notes, @CreatedByName, GETDATE()
            );", new
        {
            TenantId = tenantId,
            ItemId = itemId,
            ItemCode = itemCode,
            ItemDescription = itemDescription,
            TransactionType = transactionType,
            ReferenceNo = referenceNo,
            QuantityChange = quantityChange,
            BalanceAfter = balanceAfter,
            UnitCost = unitCost,
            SellingUnitPrice = sellingUnitPrice,
            Notes = notes,
            CreatedByName = createdByName
        }, transaction: trans);
    }

    /// <summary>
    /// Get next auto-generated GRV reference number (GRV-0001, GRV-0002, ...)
    /// </summary>
    [HttpGet("next-grv")]
    public async Task<IActionResult> GetNextGrvNumber()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        string nextGrv = await GetNextLedgerRefNoAsync(conn, tenantId, "GRV-");
        return Ok(ApiResponse<object>.Ok(new { referenceNo = nextGrv }));
    }

    /// <summary>
    /// Fetch all active stock items
    /// </summary>
    [HttpGet("stock")]
    public async Task<IActionResult> GetStock([FromQuery] string? search = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();

        var sql = @"
            SELECT Id, Code, Description, PurchaseUnitPrice, Quantity, Margin,
                   SellingUnitPrice, TotalPurchasePrice, TotalSellingPrice, RegistrationDate, IsActive
            FROM dbo.CosmeticsItems WITH (NOLOCK)
            WHERE TenantId = @TenantId AND IsActive = 1
              AND (@Search IS NULL OR Code LIKE '%' + @Search + '%' OR Description LIKE '%' + @Search + '%')
            ORDER BY Code ASC, Description ASC";

        var items = (await conn.QueryAsync<CosmeticsItemDto>(sql, new { TenantId = tenantId, Search = search })).ToList();
        return Ok(ApiResponse<List<CosmeticsItemDto>>.Ok(items));
    }

    /// <summary>
    /// Register new stock item / Add stock
    /// </summary>
    [HttpPost("items")]
    public async Task<IActionResult> AddStock([FromBody] CosmeticsItemCreateDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Code))
            return BadRequest(ApiResponse<object>.Fail("Item Code is required."));

        if (string.IsNullOrWhiteSpace(dto.Description))
            return BadRequest(ApiResponse<object>.Fail("Item Description is required."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, "COSMETICS_ADD_ITEM"))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can add cosmetics items."));
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        var currentUserName = User.Identity?.Name ?? "Staff";

        decimal margin = dto.Margin > 0 ? dto.Margin : 1.0m;
        decimal purchasePrice = dto.PurchaseUnitPrice >= 0 ? dto.PurchaseUnitPrice : 0.0m;
        decimal quantity = dto.Quantity >= 0 ? dto.Quantity : 0.0m;

        // Auto calculate if not provided
        decimal sellingPrice = dto.SellingUnitPrice > 0 ? dto.SellingUnitPrice : Math.Round(purchasePrice * margin, 2);
        decimal totalPurchase = dto.TotalPurchasePrice > 0 ? dto.TotalPurchasePrice : Math.Round(purchasePrice * quantity, 2);
        decimal totalSelling = dto.TotalSellingPrice > 0 ? dto.TotalSellingPrice : Math.Round(sellingPrice * quantity, 2);

        // Check if code already exists
        var existing = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT Id, Quantity FROM dbo.CosmeticsItems 
            WHERE TenantId = @TenantId AND Code = @Code",
            new { TenantId = tenantId, Code = dto.Code.Trim() });

        if (existing != null)
        {
            // Update existing stock: add quantity and update prices
            decimal newQty = (decimal)existing.Quantity + quantity;
            decimal newTotalPurchase = Math.Round(purchasePrice * newQty, 2);
            decimal newTotalSelling = Math.Round(sellingPrice * newQty, 2);

            var sqlUpdate = @"
                UPDATE dbo.CosmeticsItems
                SET Description = @Description,
                    PurchaseUnitPrice = @PurchaseUnitPrice,
                    Quantity = @Quantity,
                    Margin = @Margin,
                    SellingUnitPrice = @SellingUnitPrice,
                    TotalPurchasePrice = @TotalPurchasePrice,
                    TotalSellingPrice = @TotalSellingPrice,
                    UpdatedAt = GETDATE()
                WHERE Id = @Id";

            await conn.ExecuteAsync(sqlUpdate, new
            {
                Id = (int)existing.Id,
                Description = dto.Description.Trim(),
                PurchaseUnitPrice = purchasePrice,
                Quantity = newQty,
                Margin = margin,
                SellingUnitPrice = sellingPrice,
                TotalPurchasePrice = newTotalPurchase,
                TotalSellingPrice = newTotalSelling
            });

            if (quantity != 0)
            {
                string txType = dto.IsOpening ? "OPENING" : "GRV";
                string refNo = dto.IsOpening ? "OPENING" : (string.IsNullOrWhiteSpace(dto.ReferenceNo) ? $"GRV-{DateTime.UtcNow:yyyyMMddHHmmss}" : dto.ReferenceNo.Trim());
                await InsertLedgerAsync(
                    conn, tenantId, (int)existing.Id, dto.Code.Trim(), dto.Description.Trim(),
                    txType, refNo, quantity, newQty, purchasePrice, sellingPrice,
                    dto.Notes ?? (dto.IsOpening ? "Opening balance restock" : "Goods Received Voucher (GRV) purchase"),
                    currentUserName);
            }

            return Ok(ApiResponse<object>.Ok(new { message = "Stock updated successfully.", code = dto.Code.Trim(), updatedQuantity = newQty }));
        }

        // Insert new item
        var sqlInsert = @"
            INSERT INTO dbo.CosmeticsItems (
                TenantId, Code, Description, PurchaseUnitPrice, Quantity, Margin,
                SellingUnitPrice, TotalPurchasePrice, TotalSellingPrice, RegistrationDate, IsActive, CreatedAt
            )
            OUTPUT INSERTED.Id
            VALUES (
                @TenantId, @Code, @Description, @PurchaseUnitPrice, @Quantity, @Margin,
                @SellingUnitPrice, @TotalPurchasePrice, @TotalSellingPrice, CAST(GETDATE() AS DATE), 1, GETDATE()
            );";

        int newId = await conn.ExecuteScalarAsync<int>(sqlInsert, new
        {
            TenantId = tenantId,
            Code = dto.Code.Trim(),
            Description = dto.Description.Trim(),
            PurchaseUnitPrice = purchasePrice,
            Quantity = quantity,
            Margin = margin,
            SellingUnitPrice = sellingPrice,
            TotalPurchasePrice = totalPurchase,
            TotalSellingPrice = totalSelling
        });

        if (quantity != 0)
        {
            string txType = dto.IsOpening ? "OPENING" : "GRV";
            string refNo = dto.IsOpening
                ? "OPENING"
                : (string.IsNullOrWhiteSpace(dto.ReferenceNo)
                    ? await GetNextLedgerRefNoAsync(conn, tenantId, "GRV-")
                    : (dto.ReferenceNo.Trim().StartsWith("GRV-", StringComparison.OrdinalIgnoreCase)
                        ? dto.ReferenceNo.Trim()
                        : $"GRV-{dto.ReferenceNo.Trim()}"));
            await InsertLedgerAsync(
                conn, tenantId, newId, dto.Code.Trim(), dto.Description.Trim(),
                txType, refNo, quantity, quantity, purchasePrice, sellingPrice,
                dto.Notes ?? (dto.IsOpening ? "Opening stock registration" : "Initial GRV purchase registration"),
                currentUserName);
        }

        return Ok(ApiResponse<object>.Ok(new { id = newId, code = dto.Code.Trim(), message = "Item registered successfully." }));
    }

    /// <summary>
    /// Restock an existing item (Opening Balance or GRV Purchase) and record in Stock Ledger
    /// </summary>
    [HttpPost("items/{id:int}/restock")]
    public async Task<IActionResult> RestockItem(int id, [FromBody] CosmeticsRestockDto dto)
    {
        if (dto.Quantity <= 0)
            return BadRequest(ApiResponse<object>.Fail("Restock quantity must be greater than zero."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, "COSMETICS_RESTOCK"))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can restock cosmetics items."));
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        var currentUserName = User.Identity?.Name ?? "Staff";

        var existing = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT Id, Code, Description, PurchaseUnitPrice, Quantity, Margin, SellingUnitPrice
            FROM dbo.CosmeticsItems
            WHERE Id = @Id AND TenantId = @TenantId AND IsActive = 1",
            new { Id = id, TenantId = tenantId });

        if (existing == null)
            return NotFound(ApiResponse<object>.Fail("Cosmetics item not found."));

        decimal oldQty = (decimal)existing.Quantity;
        decimal newQty = oldQty + dto.Quantity;
        decimal purchasePrice = dto.PurchaseUnitPrice.HasValue && dto.PurchaseUnitPrice.Value >= 0 ? dto.PurchaseUnitPrice.Value : (decimal)existing.PurchaseUnitPrice;
        decimal marginVal = dto.Margin.HasValue && dto.Margin.Value > 0 ? dto.Margin.Value : (decimal)existing.Margin;
        decimal sellingPrice = dto.SellingUnitPrice.HasValue && dto.SellingUnitPrice.Value > 0
            ? dto.SellingUnitPrice.Value
            : (dto.PurchaseUnitPrice.HasValue || dto.Margin.HasValue ? Math.Round(purchasePrice * marginVal, 2) : (decimal)existing.SellingUnitPrice);

        await conn.ExecuteAsync(@"
            UPDATE dbo.CosmeticsItems
            SET Quantity = @Quantity,
                PurchaseUnitPrice = @PurchaseUnitPrice,
                Margin = @Margin,
                SellingUnitPrice = @SellingUnitPrice,
                TotalPurchasePrice = @TotalPurchasePrice,
                TotalSellingPrice = @TotalSellingPrice,
                UpdatedAt = GETDATE()
            WHERE Id = @Id AND TenantId = @TenantId",
            new
            {
                Id = id,
                TenantId = tenantId,
                Quantity = newQty,
                PurchaseUnitPrice = purchasePrice,
                Margin = marginVal,
                SellingUnitPrice = sellingPrice,
                TotalPurchasePrice = Math.Round(purchasePrice * newQty, 2),
                TotalSellingPrice = Math.Round(sellingPrice * newQty, 2)
            });

        string txType = dto.IsOpening ? "OPENING" : "GRV";
        string refNo = dto.IsOpening
            ? "OPENING"
            : (string.IsNullOrWhiteSpace(dto.ReferenceNo)
                ? await GetNextLedgerRefNoAsync(conn, tenantId, "GRV-")
                : (dto.ReferenceNo.Trim().StartsWith("GRV-", StringComparison.OrdinalIgnoreCase)
                    ? dto.ReferenceNo.Trim()
                    : $"GRV-{dto.ReferenceNo.Trim()}"));
        await InsertLedgerAsync(
            conn, tenantId, id, (string)existing.Code, (string)existing.Description,
            txType, refNo, dto.Quantity, newQty, purchasePrice, sellingPrice,
            dto.Notes ?? (dto.IsOpening ? "Opening stock entry" : "Goods Received Voucher (GRV) purchase"),
            currentUserName);

        return Ok(ApiResponse<object>.Ok(new
        {
            id,
            code = (string)existing.Code,
            transactionType = txType,
            referenceNo = refNo,
            previousQuantity = oldQty,
            addedQuantity = dto.Quantity,
            updatedQuantity = newQty,
            message = $"Restocked successfully ({txType})."
        }));
    }

    /// <summary>
    /// Reset stock quantity and price for an item and log to Stock Ledger
    /// </summary>
    [HttpPost("items/reset-stock-price")]
    public async Task<IActionResult> ResetStockAndPrice([FromBody] CosmeticsResetStockPriceDto dto)
    {
        if (dto.ItemId <= 0)
            return BadRequest(ApiResponse<object>.Fail("Valid ItemId is required."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        var currentUserName = User.Identity?.Name ?? "Staff";

        var existing = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT Id, Code, Description, Quantity
            FROM dbo.CosmeticsItems
            WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = dto.ItemId, TenantId = tenantId });

        if (existing == null)
            return NotFound(ApiResponse<object>.Fail("Cosmetics item not found."));

        decimal oldQty = (decimal)existing.Quantity;
        decimal newQty = dto.Quantity >= 0 ? dto.Quantity : 0m;
        decimal purchasePrice = dto.PurchaseUnitPrice >= 0 ? dto.PurchaseUnitPrice : 0m;
        decimal marginVal = dto.Margin > 0 ? dto.Margin : 1.0m;
        decimal sellingPrice = dto.SellingUnitPrice >= 0 ? dto.SellingUnitPrice : 0m;

        await conn.ExecuteAsync(@"
            UPDATE dbo.CosmeticsItems
            SET Quantity = @Quantity,
                PurchaseUnitPrice = @PurchaseUnitPrice,
                Margin = @Margin,
                SellingUnitPrice = @SellingUnitPrice,
                TotalPurchasePrice = @TotalPurchasePrice,
                TotalSellingPrice = @TotalSellingPrice,
                UpdatedAt = GETDATE()
            WHERE Id = @Id AND TenantId = @TenantId",
            new
            {
                Id = dto.ItemId,
                TenantId = tenantId,
                Quantity = newQty,
                PurchaseUnitPrice = purchasePrice,
                Margin = marginVal,
                SellingUnitPrice = sellingPrice,
                TotalPurchasePrice = Math.Round(purchasePrice * newQty, 2),
                TotalSellingPrice = Math.Round(sellingPrice * newQty, 2)
            });

        await InsertLedgerAsync(
            conn, tenantId, dto.ItemId, (string)existing.Code, (string)existing.Description,
            "RESET", $"RST-{DateTime.UtcNow:yyyyMMddHHmmss}", newQty - oldQty, newQty, purchasePrice, sellingPrice,
            dto.Notes ?? "Stock and price reset",
            currentUserName);

        return Ok(ApiResponse<object>.Ok(new { message = "Stock and price reset successfully.", itemId = dto.ItemId, updatedQuantity = newQty }));
    }

    /// <summary>
    /// Reset stock quantity and all unit prices to 0 for ALL active cosmetics items
    /// </summary>
    [HttpPost("items/reset-all-stock-price")]
    public async Task<IActionResult> ResetAllStockAndPrice()
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, "COSMETICS_STOCK_EDIT"))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can reset stock and prices."));
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        var currentUserName = User.Identity?.Name ?? "Staff";

        var activeItems = (await conn.QueryAsync<dynamic>(@"
            SELECT Id, Code, Description, Quantity
            FROM dbo.CosmeticsItems
            WHERE TenantId = @TenantId AND IsActive = 1
              AND (Quantity <> 0 OR PurchaseUnitPrice <> 0 OR SellingUnitPrice <> 0)",
            new { TenantId = tenantId })).ToList();

        await conn.ExecuteAsync(@"
            UPDATE dbo.CosmeticsItems
            SET Quantity = 0,
                PurchaseUnitPrice = 0,
                SellingUnitPrice = 0,
                TotalPurchasePrice = 0,
                TotalSellingPrice = 0,
                UpdatedAt = GETDATE()
            WHERE TenantId = @TenantId AND IsActive = 1",
            new { TenantId = tenantId });

        string refNo = $"RSTALL-{DateTime.UtcNow:yyyyMMddHHmmss}";
        foreach (var item in activeItems)
        {
            decimal oldQty = (decimal)item.Quantity;
            if (oldQty != 0)
            {
                await InsertLedgerAsync(
                    conn, tenantId, (int)item.Id, (string)item.Code, (string)item.Description,
                    "RESET", refNo, -oldQty, 0m, 0m, 0m,
                    "Reset all unit price and stock",
                    currentUserName);
            }
        }

        return Ok(ApiResponse<object>.Ok(new { resetCount = activeItems.Count, message = $"Reset stock and unit prices to 0 for {activeItems.Count} item(s)." }));
    }

    /// <summary>
    /// Fetch Stock Ledger entries for cosmetics items
    /// </summary>
    [HttpGet("stock-ledger")]
    public async Task<IActionResult> GetStockLedger(
        [FromQuery] int? itemId = null,
        [FromQuery] string? transactionType = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] string? search = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, "COSMETICS_LEDGER"))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can view the Stock Ledger."));
        await EnsureCosmeticsStockLedgerTableAsync(conn);

        var sql = @"
            SELECT
                Id,
                ItemId,
                ItemCode,
                ItemDescription,
                TransactionType,
                ReferenceNo,
                QuantityChange,
                BalanceAfter,
                UnitCost,
                SellingUnitPrice,
                Notes,
                ISNULL(CreatedByName, 'System') AS CreatedByName,
                FORMAT(CreatedAt, 'yyyy-MM-dd HH:mm') AS CreatedAt
            FROM dbo.CosmeticsStockLedger WITH (NOLOCK)
            WHERE TenantId = @TenantId
              AND (@ItemId IS NULL OR ItemId = @ItemId)
              AND (@TransactionType IS NULL OR @TransactionType = '' OR TransactionType = @TransactionType)
              AND (@FromDate IS NULL OR CAST(CreatedAt AS DATE) >= @FromDate)
              AND (@ToDate IS NULL OR CAST(CreatedAt AS DATE) <= @ToDate)
              AND (@Search IS NULL OR @Search = ''
                   OR ItemCode LIKE '%' + @Search + '%'
                   OR ItemDescription LIKE '%' + @Search + '%'
                   OR ReferenceNo LIKE '%' + @Search + '%'
                   OR Notes LIKE '%' + @Search + '%')
            ORDER BY CreatedAt DESC, Id DESC;";

        var rows = (await conn.QueryAsync<CosmeticsStockLedgerDto>(sql, new
        {
            TenantId = tenantId,
            ItemId = itemId,
            TransactionType = transactionType?.Trim(),
            FromDate = fromDate?.Date,
            ToDate = toDate?.Date,
            Search = search?.Trim()
        })).ToList();

        return Ok(ApiResponse<List<CosmeticsStockLedgerDto>>.Ok(rows));
    }

    /// <summary>
    /// Update existing stock item
    /// </summary>
    [HttpPut("items/{id:int}")]
    public async Task<IActionResult> UpdateStockItem(int id, [FromBody] CosmeticsItemCreateDto dto)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        string requiredPerm = dto.PreserveStockAndPrice ? "COSMETICS_ITEM_MANAGE" : "COSMETICS_STOCK_EDIT";
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, requiredPerm))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can perform this action."));
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        var currentUserName = User.Identity?.Name ?? "Staff";

        var oldItem = await conn.QueryFirstOrDefaultAsync<dynamic>(
            "SELECT Code, Quantity, PurchaseUnitPrice, SellingUnitPrice FROM dbo.CosmeticsItems WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = id, TenantId = tenantId });

        if (oldItem == null) return NotFound(ApiResponse<object>.Fail("Item not found."));

        if (dto.PreserveStockAndPrice)
        {
            int descAffected = await conn.ExecuteAsync(@"
                UPDATE dbo.CosmeticsItems
                SET Description = @Description,
                    UpdatedAt = GETDATE()
                WHERE Id = @Id AND TenantId = @TenantId",
                new { Id = id, TenantId = tenantId, Description = dto.Description.Trim() });

            if (descAffected == 0) return NotFound(ApiResponse<object>.Fail("Item not found."));
            return Ok(ApiResponse<object>.Ok(new { message = "Item updated successfully." }));
        }

        decimal margin = dto.Margin > 0 ? dto.Margin : 1.0m;
        decimal purchasePrice = dto.PurchaseUnitPrice >= 0 ? dto.PurchaseUnitPrice : 0.0m;
        decimal quantity = dto.Quantity >= 0 ? dto.Quantity : 0.0m;
        decimal sellingPrice = dto.SellingUnitPrice > 0 ? dto.SellingUnitPrice : Math.Round(purchasePrice * margin, 2);
        decimal totalPurchase = dto.TotalPurchasePrice > 0 ? dto.TotalPurchasePrice : Math.Round(purchasePrice * quantity, 2);
        decimal totalSelling = dto.TotalSellingPrice > 0 ? dto.TotalSellingPrice : Math.Round(sellingPrice * quantity, 2);

        // Do not update Item Code on edit
        var sqlUpdate = @"
            UPDATE dbo.CosmeticsItems
            SET Description = @Description,
                PurchaseUnitPrice = @PurchaseUnitPrice,
                Quantity = @Quantity,
                Margin = @Margin,
                SellingUnitPrice = @SellingUnitPrice,
                TotalPurchasePrice = @TotalPurchasePrice,
                TotalSellingPrice = @TotalSellingPrice,
                UpdatedAt = GETDATE()
            WHERE Id = @Id AND TenantId = @TenantId";

        int affected = await conn.ExecuteAsync(sqlUpdate, new
        {
            Id = id,
            TenantId = tenantId,
            Description = dto.Description.Trim(),
            PurchaseUnitPrice = purchasePrice,
            Quantity = quantity,
            Margin = margin,
            SellingUnitPrice = sellingPrice,
            TotalPurchasePrice = totalPurchase,
            TotalSellingPrice = totalSelling
        });

        if (affected == 0) return NotFound(ApiResponse<object>.Fail("Item not found."));

        decimal oldQty = (decimal)oldItem.Quantity;
        decimal oldPurchasePrice = (decimal)oldItem.PurchaseUnitPrice;
        decimal oldSellingPrice = (decimal)oldItem.SellingUnitPrice;
        string existingCode = (string)oldItem.Code;
        if (quantity != oldQty || purchasePrice != oldPurchasePrice || sellingPrice != oldSellingPrice || !string.IsNullOrWhiteSpace(dto.Notes))
        {
            string adjNo = await GetNextLedgerRefNoAsync(conn, tenantId, "ADJ-");
            await InsertLedgerAsync(
                conn, tenantId, id, existingCode, dto.Description.Trim(),
                "ADJUSTMENT", adjNo, quantity - oldQty, quantity,
                purchasePrice, sellingPrice,
                string.IsNullOrWhiteSpace(dto.Notes) ? "Manual stock adjustment" : dto.Notes.Trim(),
                currentUserName);
        }

        return Ok(ApiResponse<object>.Ok(new { message = "Item updated successfully." }));
    }

    /// <summary>
    /// Soft delete stock item (hides from UI while preserving Stock Ledger & Sales Reports)
    /// </summary>
    [HttpDelete("items/{id:int}")]
    public async Task<IActionResult> DeleteStockItem(int id)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (!await HasCosmeticsPermissionAsync(conn, tenantId, "COSMETICS_DELETE_ITEM"))
            return StatusCode(403, ApiResponse<object>.Fail("Only Admin or authorized roles can delete cosmetics items."));

        int affected = await conn.ExecuteAsync(
            "UPDATE dbo.CosmeticsItems SET IsActive = 0, UpdatedAt = GETDATE() WHERE Id = @Id AND TenantId = @TenantId",
            new { Id = id, TenantId = tenantId });

        if (affected == 0) return NotFound(ApiResponse<object>.Fail("Item not found."));
        return Ok(ApiResponse<object>.Ok(new { message = "Item hidden from active inventory." }));
    }

    /// <summary>
    /// Look up client details by phone/mobile number across patient records, sales, and facial registrations
    /// </summary>
    [HttpGet("client-lookup")]
    public async Task<IActionResult> ClientLookup([FromQuery] string mobile)
    {
        if (string.IsNullOrWhiteSpace(mobile))
            return BadRequest(ApiResponse<object>.Fail("Mobile number is required."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();

        string cleanMobile = mobile.Trim();

        // 1. Try from Patients table
        var patient = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT TOP 1 FirstName, MiddleName, LastName, PrimaryPhone AS MobileNo
            FROM dbo.Patients
            WHERE TenantId = @TenantId AND (PrimaryPhone LIKE '%' + @Mobile + '%' OR SecondaryPhone LIKE '%' + @Mobile + '%')",
            new { TenantId = tenantId, Mobile = cleanMobile });

        if (patient != null)
        {
            return Ok(ApiResponse<object>.Ok(new
            {
                firstName = (string?)patient.FirstName ?? "",
                middleName = (string?)patient.MiddleName ?? "",
                lastName = (string?)patient.LastName ?? "",
                mobile = (string?)patient.MobileNo ?? cleanMobile
            }));
        }

        // 2. Try from previous CosmeticsSales
        var prevSale = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT TOP 1 FirstName, MiddleName, LastName, MobileNo
            FROM dbo.CosmeticsSales
            WHERE TenantId = @TenantId AND MobileNo LIKE '%' + @Mobile + '%'
            ORDER BY Id DESC",
            new { TenantId = tenantId, Mobile = cleanMobile });

        if (prevSale != null)
        {
            return Ok(ApiResponse<object>.Ok(new
            {
                firstName = (string?)prevSale.FirstName ?? "",
                middleName = (string?)prevSale.MiddleName ?? "",
                lastName = (string?)prevSale.LastName ?? "",
                mobile = (string?)prevSale.MobileNo ?? cleanMobile
            }));
        }

        // 3. Try from FacialRegistrations
        var facial = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
            SELECT TOP 1 FirstName, MiddleName, LastName, Mobile
            FROM dbo.FacialRegistrations
            WHERE TenantId = @TenantId AND Mobile LIKE '%' + @Mobile + '%'
            ORDER BY Id DESC",
            new { TenantId = tenantId, Mobile = cleanMobile });

        if (facial != null)
        {
            return Ok(ApiResponse<object>.Ok(new
            {
                firstName = (string?)facial.FirstName ?? "",
                middleName = (string?)facial.MiddleName ?? "",
                lastName = (string?)facial.LastName ?? "",
                mobile = (string?)facial.Mobile ?? cleanMobile
            }));
        }

        return Ok(ApiResponse<object?>.Ok(null));
    }

    /// <summary>
    /// Process and record a cash sale
    /// </summary>
    [HttpPost("sales")]
    public async Task<IActionResult> ProcessCashSale([FromBody] CosmeticsSaleCreateDto dto)
    {
        if (dto.Items == null || dto.Items.Count == 0)
            return BadRequest(ApiResponse<object>.Fail("At least one sale item is required."));

        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();
        if (conn.State != System.Data.ConnectionState.Open) conn.Open();
        await EnsureCosmeticsStockLedgerTableAsync(conn);
        using var trans = conn.BeginTransaction();

        try
        {
            // Generate Invoice Number (CS-YYYY-XXXX)
            var maxId = await conn.ExecuteScalarAsync<int?>("SELECT MAX(Id) FROM dbo.CosmeticsSales WITH (TABLOCKX)", transaction: trans) ?? 0;
            string invNo = $"CS-{DateTime.UtcNow:yyyy}-{(maxId + 1):D4}";

            decimal totalAmount = 0m;
            foreach (var line in dto.Items)
            {
                decimal qty = line.Quantity > 0 ? line.Quantity : 1.0m;
                totalAmount += Math.Round(qty * line.UnitPrice, 2);
            }
            if (dto.TotalAmount > 0) totalAmount = dto.TotalAmount;

            var currentUserName = User.Identity?.Name ?? "Cashier";
            string payStatus = string.Equals(dto.PaymentStatus, "Waived", StringComparison.OrdinalIgnoreCase)
                ? "Waived"
                : (string.Equals(dto.PaymentStatus, "Pending", StringComparison.OrdinalIgnoreCase) ? "Pending" : "Paid");

            var sqlSale = @"
                INSERT INTO dbo.CosmeticsSales (
                    TenantId, InvoiceNumber, MobileNo, FirstName, MiddleName, LastName,
                    IsPlc, IsOther, TotalAmount, PaymentStatus, SaleDate, SaleTime, CreatedByName, CreatedAt
                )
                OUTPUT INSERTED.Id
                VALUES (
                    @TenantId, @InvoiceNumber, @MobileNo, @FirstName, @MiddleName, @LastName,
                    @IsPlc, @IsOther, @TotalAmount, @PaymentStatus, CAST(GETDATE() AS DATE), CAST(GETDATE() AS TIME(0)), @CreatedByName, GETDATE()
                );";

            int saleId = await conn.ExecuteScalarAsync<int>(sqlSale, new
            {
                TenantId = tenantId,
                InvoiceNumber = invNo,
                MobileNo = dto.MobileNo?.Trim(),
                FirstName = dto.FirstName?.Trim(),
                MiddleName = dto.MiddleName?.Trim(),
                LastName = dto.LastName?.Trim(),
                IsPlc = dto.IsPlc,
                IsOther = dto.IsOther,
                TotalAmount = totalAmount,
                PaymentStatus = payStatus,
                CreatedByName = currentUserName
            }, transaction: trans);

            // Insert line items and decrement stock
            foreach (var item in dto.Items)
            {
                decimal lineQty = item.Quantity > 0 ? item.Quantity : 1.0m;
                decimal linePrice = item.UnitPrice;
                decimal lineTotal = Math.Round(lineQty * linePrice, 2);

                // Fetch item info for PurchaseUnitPrice
                var stockItem = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                    SELECT Id, PurchaseUnitPrice, Quantity FROM dbo.CosmeticsItems 
                    WHERE TenantId = @TenantId AND (Id = @ItemId OR Code = @Code)",
                    new { TenantId = tenantId, ItemId = item.ItemId, Code = item.ItemCode },
                    transaction: trans);

                decimal purchaseUnit = stockItem != null ? (decimal)stockItem.PurchaseUnitPrice : 0.0m;
                int? matchedItemId = stockItem != null ? (int)stockItem.Id : item.ItemId;

                var sqlLine = @"
                    INSERT INTO dbo.CosmeticsSaleItems (
                        TenantId, SaleId, ItemId, ItemCode, ItemDescription,
                        Quantity, UnitPrice, TotalPrice, PurchaseUnitPrice, CreatedAt
                    )
                    VALUES (
                        @TenantId, @SaleId, @ItemId, @ItemCode, @ItemDescription,
                        @Quantity, @UnitPrice, @TotalPrice, @PurchaseUnitPrice, GETDATE()
                    );";

                await conn.ExecuteAsync(sqlLine, new
                {
                    TenantId = tenantId,
                    SaleId = saleId,
                    ItemId = matchedItemId,
                    ItemCode = item.ItemCode,
                    ItemDescription = item.ItemDescription,
                    Quantity = lineQty,
                    UnitPrice = linePrice,
                    TotalPrice = lineTotal,
                    PurchaseUnitPrice = purchaseUnit
                }, transaction: trans);

                // Decrement stock balance and log SALE to stock ledger
                if (matchedItemId.HasValue)
                {
                    decimal oldBalance = stockItem != null ? (decimal)stockItem.Quantity : 0m;
                    decimal newBalance = oldBalance - lineQty >= 0 ? oldBalance - lineQty : 0m;

                    await conn.ExecuteAsync(@"
                        UPDATE dbo.CosmeticsItems
                        SET Quantity = CASE WHEN Quantity - @Qty >= 0 THEN Quantity - @Qty ELSE 0 END,
                            TotalPurchasePrice = PurchaseUnitPrice * (CASE WHEN Quantity - @Qty >= 0 THEN Quantity - @Qty ELSE 0 END),
                            TotalSellingPrice = SellingUnitPrice * (CASE WHEN Quantity - @Qty >= 0 THEN Quantity - @Qty ELSE 0 END),
                            UpdatedAt = GETDATE()
                        WHERE Id = @ItemId AND TenantId = @TenantId",
                        new { Qty = lineQty, ItemId = matchedItemId.Value, TenantId = tenantId },
                        transaction: trans);

                    await InsertLedgerAsync(
                        conn, tenantId, matchedItemId.Value, item.ItemCode, item.ItemDescription,
                        "SALE", invNo, -lineQty, newBalance, purchaseUnit, linePrice,
                        $"Cosmetics sale ({(dto.IsPlc ? "PLC" : "Other")})", currentUserName, trans);
                }
            }

            trans.Commit();

            return Ok(ApiResponse<object>.Ok(new
            {
                saleId = saleId,
                invoiceNumber = invNo,
                totalAmount = totalAmount,
                message = "Sale processed and stock updated successfully."
            }));
        }
        catch (Exception ex)
        {
            trans.Rollback();
            return StatusCode(500, ApiResponse<object>.Fail($"Failed to process sale: {ex.Message}"));
        }
    }

    /// <summary>
    /// Itemized Cosmetics Sales Report with metrics
    /// </summary>
    [HttpGet("reports/sales")]
    public async Task<IActionResult> GetSalesReport(
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] string? search = null,
        [FromQuery] bool? isPlc = null)
    {
        byte tenantId = HttpContext.Items["TenantId"] is byte t ? t : (byte)1;
        using var conn = _dbFactory.CreateConnection();

        DateTime fDate = fromDate ?? DateTime.Today.AddDays(-30);
        DateTime tDate = toDate ?? DateTime.Today;

        var sql = @"
            SELECT 
                cs.Id,
                cs.InvoiceNumber,
                FORMAT(cs.SaleDate, 'yyyy-MM-dd') AS SaleDate,
                CONVERT(VARCHAR(8), cs.SaleTime, 108) AS SaleTime,
                ISNULL(NULLIF(cs.FullName, ''), 'Walk-in Client') AS ClientName,
                ISNULL(cs.MobileNo, '-') AS MobileNo,
                CASE WHEN cs.IsPlc = 1 THEN 'PLC' ELSE 'Standard' END AS TransactionCategory,
                cs.IsPlc,
                csi.ItemCode,
                csi.ItemDescription,
                csi.Quantity,
                csi.UnitPrice,
                csi.TotalPrice,
                csi.PurchaseUnitPrice,
                (csi.TotalPrice - (csi.PurchaseUnitPrice * csi.Quantity)) AS Profit,
                ISNULL(cs.CreatedByName, 'Cashier') AS Cashier
            FROM dbo.CosmeticsSales cs WITH (NOLOCK)
            INNER JOIN dbo.CosmeticsSaleItems csi WITH (NOLOCK) ON cs.Id = csi.SaleId
            WHERE cs.TenantId = @TenantId
              AND cs.SaleDate >= @FromDate AND cs.SaleDate <= @ToDate
              AND (@IsPlc IS NULL OR cs.IsPlc = @IsPlc)
              AND (@Search IS NULL 
                   OR cs.InvoiceNumber LIKE '%' + @Search + '%'
                   OR cs.FullName LIKE '%' + @Search + '%'
                   OR cs.MobileNo LIKE '%' + @Search + '%'
                   OR csi.ItemCode LIKE '%' + @Search + '%'
                   OR csi.ItemDescription LIKE '%' + @Search + '%')
            ORDER BY cs.SaleDate DESC, cs.Id DESC;";

        var rows = (await conn.QueryAsync<CosmeticsSalesReportRowDto>(sql, new
        {
            TenantId = tenantId,
            FromDate = fDate,
            ToDate = tDate,
            IsPlc = isPlc,
            Search = search
        })).ToList();

        decimal totalRevenue = rows.Sum(r => r.TotalPrice);
        decimal totalCost = rows.Sum(r => r.PurchaseUnitPrice * r.Quantity);
        decimal totalProfit = totalRevenue - totalCost;
        decimal totalItemsSold = rows.Sum(r => r.Quantity);
        int totalInvoices = rows.Select(r => r.InvoiceNumber).Distinct().Count();

        var summary = new CosmeticsSalesReportSummaryDto
        {
            TotalRevenue = totalRevenue,
            TotalCost = totalCost,
            TotalProfit = totalProfit,
            TotalItemsSold = totalItemsSold,
            TotalInvoices = totalInvoices,
            Items = rows
        };

        return Ok(ApiResponse<CosmeticsSalesReportSummaryDto>.Ok(summary));
    }
}
