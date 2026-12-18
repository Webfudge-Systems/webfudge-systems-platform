export default function VendorHome() {
  return (
    <main className="min-h-screen bg-canvas">
      <div className="container mx-auto px-4 py-16">
        <div className="text-center">
          <h1 className="text-4xl font-semibold tracking-[-0.02em] text-ink mb-2">
            Vendor Portal
          </h1>
          <p className="text-base text-ink-2 mb-8">
            Vendor Management & Licensing
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mt-12">
            <div className="bg-white p-6 rounded-card shadow-card text-left">
              <h3 className="text-lg font-semibold text-ink mb-1">Dashboard</h3>
              <p className="text-ink-2 text-sm">Overview and analytics</p>
            </div>
            <div className="bg-white p-6 rounded-card shadow-card text-left">
              <h3 className="text-lg font-semibold text-ink mb-1">Licenses</h3>
              <p className="text-ink-2 text-sm">Manage licenses</p>
            </div>
            <div className="bg-white p-6 rounded-card shadow-card text-left">
              <h3 className="text-lg font-semibold text-ink mb-1">Organizations</h3>
              <p className="text-ink-2 text-sm">Client organizations</p>
            </div>
            <div className="bg-white p-6 rounded-card shadow-card text-left">
              <h3 className="text-lg font-semibold text-ink mb-1">Revenue</h3>
              <p className="text-ink-2 text-sm">Track revenue</p>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
