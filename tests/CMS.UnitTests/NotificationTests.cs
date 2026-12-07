using CMS.Application.Notifications;
using CMS.Application.Pharmacy;
using CMS.Shared.DTOs;
using System.Reflection;
using Xunit;

namespace CMS.UnitTests;

public class NotificationServiceUnitTests
{
    [Fact]
    public void DispenseDrugAsync_AcceptsTenantIdParameterWithDefault()
    {
        var method = typeof(PharmacyService).GetMethod("DispenseDrugAsync");
        Assert.NotNull(method);

        var parameters = method.GetParameters();
        Assert.True(parameters.Length >= 2);
        Assert.Equal(typeof(DispenseDrugDto), parameters[0].ParameterType);
        Assert.Equal(typeof(byte), parameters[1].ParameterType);
        Assert.True(parameters[1].HasDefaultValue);
        Assert.Equal((byte)1, parameters[1].DefaultValue);
    }

    [Fact]
    public void NotificationService_ExposesRequiredNotificationPipelineMethods()
    {
        var type = typeof(NotificationService);

        var enqueueMethod = type.GetMethod("EnqueueNotificationAsync");
        Assert.NotNull(enqueueMethod);

        var getMethod = type.GetMethod("GetNotificationsAsync");
        Assert.NotNull(getMethod);

        var markReadMethod = type.GetMethod("MarkAsReadAsync");
        Assert.NotNull(markReadMethod);

        var markAllMethod = type.GetMethod("MarkAllAsReadAsync");
        Assert.NotNull(markAllMethod);

        var broadcastMethod = type.GetMethod("BroadcastNotificationAsync");
        Assert.NotNull(broadcastMethod);

        var saveRulesMethod = type.GetMethod("SaveRoleNotificationRulesAsync");
        Assert.NotNull(saveRulesMethod);
    }
}
