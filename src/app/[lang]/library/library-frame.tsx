import { SchoolFooter } from '@/components/school-site';
import { SchoolNavigation } from '@/components/school-navigation';
import { prisma } from '@/lib/prisma';

/** School header and footer around the library pages (they bring their own <main>). */
export default async function LibraryFrame({ children }: { children: React.ReactNode }) {
  const settings = await prisma.schoolSettings.findUnique({ where: { id: 'main' } });
  return (
    <div className="school-site">
      <SchoolNavigation logoImagePath={settings?.logoImagePath ?? null} logoImageAlt={settings?.logoImageAlt ?? null} />
      {children}
      <SchoolFooter settings={settings} />
    </div>
  );
}
