'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function EmisPageRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/?tab=emis');
  }, [router]);
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
      Redirecting to dashboard…
    </div>
  );
}
