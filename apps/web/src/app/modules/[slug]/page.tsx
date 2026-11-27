import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Construction } from 'lucide-react';
import { MODULE_INFO } from '@/lib/modules';
import { Card, CardContent } from '@/components/ui/card';

/** Trang thông báo trung thực cho module CHƯA triển khai – không hiển thị dữ liệu giả. */
export default async function ModulePlaceholder({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const info = MODULE_INFO[slug];
  if (!info) notFound();
  return (
    <div className="max-w-2xl">
      <h1 className="mb-4 text-xl font-semibold text-navy">{info.title}</h1>
      <Card>
        <CardContent className="flex gap-4">
          <Construction className="h-8 w-8 shrink-0 text-amber-500" />
          <div className="text-sm">
            <p className="font-medium">Module này chưa được triển khai.</p>
            <p className="mt-1 text-slate-500">Theo kế hoạch Phase 1, module sẽ được xây dựng ở <b>Sprint {info.sprint}</b>. Phạm vi dự kiến:</p>
            <ul className="mt-2 list-disc pl-5 text-slate-600">
              {info.scope.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-3">
              <Link href="/projects" className="text-accent hover:underline">
                ← Quay lại Quản lý dự án
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function generateStaticParams() {
  return Object.keys(MODULE_INFO).map((slug) => ({ slug }));
}
