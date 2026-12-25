-- ============================================================================
-- Duplicate all services in category 'Procedure' into category 'Other Procedures'
-- Copies Code (with '-OTH' suffix to keep codes distinct), Name, Department,
-- Price, Taxable, IsActive, Description, and TenantId.
-- Safe to re-run (skips any service already duplicated in 'Other Procedures').
-- ============================================================================

INSERT INTO dbo.Services (
    TenantId,
    Code,
    Name,
    Category,
    Department,
    Price,
    Taxable,
    IsActive,
    Description,
    CreatedAt,
    UpdatedAt
)
SELECT
    s.TenantId,
    CASE
        WHEN LEN(s.Code) <= 46 THEN s.Code + '-OTH'
        ELSE LEFT(s.Code, 46) + '-OTH'
    END AS Code,
    s.Name,
    N'Other Procedures' AS Category,
    s.Department,
    s.Price,
    s.Taxable,
    s.IsActive,
    s.Description,
    GETDATE() AS CreatedAt,
    GETDATE() AS UpdatedAt
FROM dbo.Services s
WHERE s.Category = N'Procedure'
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.Services existing
      WHERE existing.TenantId = s.TenantId
        AND existing.Category = N'Other Procedures'
        AND existing.Name = s.Name
  );
