'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function GoalsPageRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/?tab=goals');
  }, [router]);
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
      Redirecting to dashboard…
    </div>
  );
}
