import { Suspense } from 'react';
import { TripSkeleton } from '@/components/ui';
import { TripWorkspace } from '@/components/trip/TripWorkspace';

async function TripParamsLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripWorkspace tripId={id} />;
}

export default function TripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<TripSkeleton />}>
      <TripParamsLoader params={params} />
    </Suspense>
  );
}
