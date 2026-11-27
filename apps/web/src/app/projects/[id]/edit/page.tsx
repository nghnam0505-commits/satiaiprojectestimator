'use client';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Project } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { ProjectForm } from '@/components/project-form';
import { ErrorBox, Loading } from '@/components/ui/states';

export default function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading, error } = useQuery({ queryKey: ['project', id], queryFn: () => api<Project>(`/projects/${id}`) });
  return (
    <div className="max-w-5xl">
      <PageHeader title="Sửa thông tin dự án" />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && <ProjectForm project={data} />}
    </div>
  );
}
