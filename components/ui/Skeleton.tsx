export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[var(--radius-card)] bg-[var(--blue)]/60 border border-[var(--border)] ${className}`}
      aria-hidden="true"
    />
  );
}

export function TripSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-5 w-60" />
      </div>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  );
}
