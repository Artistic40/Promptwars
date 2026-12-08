export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[var(--radius)] bg-[var(--surface)] border border-[var(--border)] ${className}`}
      aria-hidden="true"
    />
  );
}

export function TripSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
