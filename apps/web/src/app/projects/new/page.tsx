import { PageHeader } from '@/components/page-header';
import { ProjectForm } from '@/components/project-form';

export default function NewProjectPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Tạo dự án mới" description="Mã dự án được hệ thống tự sinh khi lưu (DA-Năm-Số thứ tự)" />
      <ProjectForm />
    </div>
  );
}
