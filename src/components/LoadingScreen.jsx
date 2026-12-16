// Modern Shimmer / Skeletal loader primitives with dark & light theme support

export function Shimmer({ className = '', rounded = 'rounded-xl' }) {
  return (
    <div
      className={`relative overflow-hidden bg-slate-200/70 dark:bg-white/10 ${rounded} ${className}`}
    >
      <div
        className="absolute inset-0 -translate-x-full animate-[shimmer_1.8s_infinite] bg-gradient-to-r from-transparent via-white/50 dark:via-white/15 to-transparent"
        style={{
          backgroundImage:
            'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.6) 50%, rgba(255,255,255,0) 100%)',
        }}
      />
    </div>
  )
}

function SkL({ className = '' }) {
  return <Shimmer className={className} rounded="rounded-lg" />
}

function Sk({ className = '', style = {} }) {
  return (
    <div
      style={style}
      className={`relative overflow-hidden bg-white/10 rounded-lg ${className}`}
    >
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.8s_infinite] bg-gradient-to-r from-transparent via-white/15 to-transparent" />
    </div>
  )
}

function TopBarSkeleton() {
  return (
    <header className="h-[64px] bg-white/80 dark:bg-[#0d0c1a]/85 backdrop-blur-xl border-b border-gray-100 dark:border-white/10 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <Shimmer className="w-8 h-8 rounded-full" />
        <div className="space-y-1.5">
          <Shimmer className="h-4 w-28 rounded-md" />
          <Shimmer className="h-2.5 w-36 rounded-md" />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Shimmer className="h-8 w-24 rounded-full hidden sm:block" />
        <Shimmer className="w-9 h-9 rounded-full" />
      </div>
    </header>
  )
}

/* ── Overview skeleton ───────────────────────────────────────────── */
function OverviewSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      {/* Hero banner skeleton */}
      <div className="rounded-2xl sm:rounded-3xl overflow-hidden h-[220px] sm:h-[230px] relative shadow-lg">
        <Shimmer className="w-full h-full rounded-2xl sm:rounded-3xl !bg-[#1c1954]" />
      </div>

      {/* Announcements + booking banner card skeleton */}
      <div className="rounded-2xl overflow-hidden h-24 sm:h-20 shadow-md">
        <Shimmer className="w-full h-full rounded-2xl !bg-[#262367]/90" />
      </div>

      {/* Facility slots section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <Shimmer className="h-4 w-36 rounded-md" />
            <Shimmer className="h-2.5 w-24 rounded-md" />
          </div>
          <Shimmer className="h-6 w-16 rounded-md" />
        </div>

        {/* Days selector pill tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[...Array(5)].map((_, i) => (
            <Shimmer key={i} className="h-9 w-20 rounded-xl flex-shrink-0" />
          ))}
        </div>

        {/* Facilities cards grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-4 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-1.5">
                  <Shimmer className="h-3.5 w-24 rounded-md" />
                  <Shimmer className="h-2.5 w-16 rounded-md" />
                </div>
                <Shimmer className="w-8 h-8 rounded-xl" />
              </div>
              <div className="space-y-2 pt-2">
                {[...Array(4)].map((_, j) => (
                  <div key={j} className="flex items-center justify-between py-1 border-t border-gray-50 dark:border-white/5">
                    <Shimmer className="h-2.5 w-16 rounded" />
                    <Shimmer className="h-4 w-12 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ── Book Facility skeleton ──────────────────────────────────────── */
function BookingSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div className="space-y-1.5">
        <Shimmer className="h-6 w-44 rounded-md" />
        <Shimmer className="h-3 w-64 rounded-md" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-5 space-y-3 shadow-sm">
              <Shimmer className="h-4 w-32 rounded-md" />
              <div className="grid grid-cols-2 gap-3">
                <Shimmer className="h-12 rounded-xl" />
                <Shimmer className="h-12 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
        <div className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-5 space-y-4 h-fit shadow-sm">
          <Shimmer className="h-4 w-28 rounded-md" />
          <Shimmer className="h-24 rounded-xl" />
          <Shimmer className="h-10 rounded-xl" />
        </div>
      </div>
    </div>
  )
}

/* ── My Bookings skeleton ────────────────────────────────────────── */
function MyBookingsSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-5">
      <div className="space-y-1.5">
        <Shimmer className="h-6 w-40 rounded-md" />
        <Shimmer className="h-3 w-56 rounded-md" />
      </div>
      <div className="flex gap-2">
        {[...Array(4)].map((_, i) => (
          <Shimmer key={i} className="h-8 w-24 rounded-full flex-shrink-0" />
        ))}
      </div>
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <Shimmer className="w-12 h-12 rounded-2xl flex-shrink-0" />
              <div className="space-y-2">
                <Shimmer className="h-4 w-44 rounded-md" />
                <Shimmer className="h-3 w-32 rounded-md" />
                <Shimmer className="h-2.5 w-24 rounded-md" />
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center">
              <Shimmer className="h-8 w-20 rounded-xl" />
              <Shimmer className="h-8 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── Guide & Rules skeleton ──────────────────────────────────────── */
function GuideSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-4">
      <div className="space-y-1.5 mb-6">
        <Shimmer className="h-6 w-44 rounded-md" />
        <Shimmer className="h-3 w-72 rounded-md" />
      </div>
      {[...Array(5)].map((_, i) => (
        <div key={i} className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shimmer className="w-8 h-8 rounded-xl" />
            <Shimmer className="h-3.5 w-48 rounded-md" />
          </div>
          <Shimmer className="w-4 h-4 rounded-full" />
        </div>
      ))}
    </div>
  )
}

/* ── Generic content skeleton ────────────────────────────────────── */
function GenericSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="space-y-1.5">
        <Shimmer className="h-6 w-44 rounded-md" />
        <Shimmer className="h-3 w-60 rounded-md" />
      </div>
      <div className="space-y-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-white dark:bg-white/[0.04] rounded-2xl border border-gray-100 dark:border-white/10 p-5 shadow-sm space-y-3">
            <Shimmer className="h-4 w-48 rounded-md" />
            <Shimmer className="h-3 w-full rounded-md" />
            <Shimmer className="h-3 w-3/4 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function LoadingScreen({ type = 'student', page = 'overview' }) {
  const pageContent = {
    overview: <OverviewSkeleton />,
    book: <BookingSkeleton />,
    reserve: <BookingSkeleton />,
    bookings: <MyBookingsSkeleton />,
    guide: <GuideSkeleton />,
  }

  const content = pageContent[page] ?? <GenericSkeleton />

  return (
    <div className="flex flex-col min-h-screen overflow-hidden bg-[#F0F4FF] dark:bg-[#0d0c1a]">
      <TopBarSkeleton />
      <main className="flex-1 overflow-y-auto pb-28">
        {content}
      </main>
    </div>
  )
}
