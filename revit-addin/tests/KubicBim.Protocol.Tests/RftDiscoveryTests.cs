using System;
using System.IO;
using KubicBim.Protocol;
using Xunit;

namespace KubicBim.Protocol.Tests
{
    public sealed class RftDiscoveryTests
    {
        [Fact]
        public void DiscoversLocalizedRftByCategoryWithGenericFallback()
        {
            var tmpDir = Path.Combine(Path.GetTempPath(), "kubicbim_rft_test_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tmpDir);
            try
            {
                var furn = Path.Combine(tmpDir, "Mobiliario métrico.rft");
                var casework = Path.Combine(tmpDir, "Metric Casework.rft");
                var generic = Path.Combine(tmpDir, "Metric Generic Model.rft");
                File.WriteAllText(furn, "mock");
                File.WriteAllText(casework, "mock");
                File.WriteAllText(generic, "mock");

                Assert.Equal(furn, RftDiscovery.DiscoverRftTemplatePath("OST_Furniture", tmpDir));
                Assert.Equal(casework, RftDiscovery.DiscoverRftTemplatePath("OST_Casework", tmpDir));
                Assert.Equal(generic, RftDiscovery.DiscoverRftTemplatePath("OST_PlumbingFixtures", tmpDir));
            }
            finally
            {
                Directory.Delete(tmpDir, recursive: true);
            }
        }
    }
}
