import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardList,
  FlaskConical,
  GraduationCap,
  Newspaper,
  Phone,
} from 'lucide-react';
import { getI18n } from '@/i18n/page';
import { NewsCard } from '@/components/news/news-card';
import { publishedNews } from '@/lib/news';
import { prisma } from '@/lib/prisma';
import '@/components/news/news.css';
import {
  PublicContact,
  type PublicSchoolContent,
  SchoolContentGrid,
  SchoolHeroPhoto,
  SchoolSite,
  SectionHeading,
} from '@/components/school-site';
import { SchoolReveal, SchoolTabs } from '@/components/school-home-interactions';

// Cached (ISR). Admin edits refresh it immediately via revalidatePublicPages();
// the 5-minute window only matters for changes made outside the admin pages.
export const revalidate = 300;

const exploreLinks = [
  { href: '/about', eyebrow: 'exploreAboutEyebrow', title: 'exploreAboutTitle', description: 'exploreAboutText', icon: Building2, className: 'school-explore-about' },
  { href: '/academics', eyebrow: null, title: 'exploreAcademicsTitle', description: 'exploreAcademicsText', icon: GraduationCap, className: 'school-explore-academics' },
  { href: '/activities', eyebrow: 'exploreActivitiesEyebrow', title: 'exploreActivitiesTitle', description: 'exploreActivitiesText', icon: FlaskConical, className: 'school-explore-activities' },
] as const;

const quickLinks = [
  { href: '/library', label: 'library', text: 'libraryText', icon: BookOpen },
  { href: '/learn', label: 'learn', text: 'learnText', icon: ClipboardList },
  { href: '/news', label: 'news', text: 'newsText', icon: Newspaper },
  { href: '/contact', label: 'contact', text: 'contactText', icon: Phone },
] as const;

export default async function HomePage() {
  const { m, path, intl } = await getI18n();
  const h = m.home;
  const [settings, activities, projects, staff, news, books] = await Promise.all([
    prisma.schoolSettings.findUnique({ where: { id: 'main' } }),
    prisma.schoolContent.findMany({ where: { kind: 'ACTIVITY', isPublished: true }, orderBy: [{ eventDate: 'desc' }, { updatedAt: 'desc' }], take: 3 }),
    prisma.schoolContent.findMany({ where: { kind: 'STUDENT_PROJECT', isPublished: true }, orderBy: { updatedAt: 'desc' }, take: 3 }),
    prisma.schoolContent.findMany({ where: { kind: 'STAFF_PROFILE', isPublished: true }, orderBy: { updatedAt: 'desc' }, take: 3 }),
    publishedNews(3),
    prisma.book.findMany({ where: { isPublished: true, bookType: 'GRADE_BASED' }, orderBy: { title: 'asc' }, take: 4, select: { id: true, title: true, description: true, subject: { select: { name: true, grade: { select: { name: true } } } } } }),
  ]);

  // "School life" tabs: only the kinds the school has published something for.
  const lifeTab = (id: string, label: string, items: PublicSchoolContent[], href: string, action: string) => ({
    id,
    label,
    content: <>
      <SchoolContentGrid items={items} emptyTitle="" emptyText="" />
      <Link className="school-text-link school-tabs-more" href={path(href)}>{action} <ArrowRight size={16} aria-hidden="true" className="flip-rtl" /></Link>
    </>,
  });
  const lifeTabs = [
    ...(activities.length ? [lifeTab('activities', m.nav.activities, activities, '/activities', h.activitiesAction)] : []),
    ...(projects.length ? [lifeTab('students', m.nav.studentWork, projects, '/students', h.studentsAction)] : []),
    ...(staff.length ? [lifeTab('staff', m.nav.staff, staff, '/staff', h.staffAction)] : []),
  ];

  return <SchoolSite settings={settings}>
    <section className="school-home-hero">
      <div className="school-home-hero-media">
        <SchoolHeroPhoto settings={settings} />
      </div>
      <div className="school-home-hero-inner">
        <div className="school-home-copy">
          <span className="school-eyebrow">{m.common.schoolNameUpper} <i aria-hidden="true" /> {m.common.gradesUpper}</span>
          <h1>{h.welcome}<br /><em>{h.welcomeName}</em></h1>
          <p>{h.intro}</p>
          <div className="school-home-actions">
            <Link className="school-button school-button-primary" href={path('/about')}>{h.discover} <ChevronRight size={18} className="flip-rtl" /></Link>
            <Link className="school-button school-button-outline" href={path('/library')}><BookOpen size={18} /> {m.site.exploreLibrary}</Link>
          </div>
          <span className="school-home-tagline">“{m.common.tagline}”</span>
        </div>
      </div>
    </section>

    <nav className="school-quick-links" aria-label={m.nav.quickLinks}>
      {quickLinks.map(({ href, label, text, icon: Icon }) => <Link href={path(href)} key={href}>
        <span className="school-quick-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
        <span><strong>{label === 'learn' ? m.learn.title : m.nav[label]}</strong><small>{m.nav[text]}</small></span>
      </Link>)}
    </nav>

    {/* Sections appear once the school has published something for them. */}
    <SchoolReveal>
      <section className="school-home-section school-explore-section" id="explore-wla">
        <div className="school-section-wrap">
          <SectionHeading eyebrow={h.discoverEyebrow} title={h.discoverTitle} description={h.discoverText} />
          <div className="school-explore-grid">
            {exploreLinks.map(({ href, eyebrow, title, description, icon: Icon, className }) => <Link className={`school-explore-card ${className}`} href={path(href)} key={href}>
              <span className="school-explore-icon"><Icon size={24} strokeWidth={1.6} /></span>
              <span className="school-explore-eyebrow">{eyebrow ? h[eyebrow] : m.common.gradesUpper}</span>
              <strong>{h[title]}</strong>
              <span className="school-explore-description">{h[description]}</span>
              <span className="school-explore-arrow" aria-hidden="true"><ArrowUpRight size={20} className="flip-rtl" /></span>
            </Link>)}
          </div>
        </div>
      </section>
    </SchoolReveal>

    {news.length > 0 && <SchoolReveal>
      <section className="school-home-section school-home-tinted">
        <div className="school-section-wrap">
          <SectionHeading eyebrow={h.newsEyebrow} title={h.newsTitle} description={h.newsText} href={path('/news')} action={h.newsAction} />
          <div className="news-grid news-home-grid">{news.map((story) => <NewsCard key={story.id} story={story} href={path(`/news/${story.id}`)} m={m} intl={intl} />)}</div>
        </div>
      </section>
    </SchoolReveal>}

    {lifeTabs.length > 0 && <SchoolReveal>
      <section className="school-home-section">
        <div className="school-section-wrap">
          <SectionHeading eyebrow={h.exploreActivitiesEyebrow} title={h.galleryTitle} description={h.galleryText} />
          <SchoolTabs label={m.nav.schoolLife} tabs={lifeTabs} />
        </div>
      </section>
    </SchoolReveal>}

    <SchoolReveal>
      <section className="school-academics-band">
        <div><span className="school-eyebrow">{h.academicsEyebrow}</span><h2>{h.academicsTitle}</h2><p>{h.academicsText}</p></div>
        <Link className="school-button school-button-light" href={path('/academics')}>{h.academicsAction} <ChevronRight size={17} className="flip-rtl" /></Link>
      </section>
    </SchoolReveal>

    <SchoolReveal>
      <section className="school-home-library">
        <div className="school-library-banner">
          <span className="school-library-icon"><BookOpen size={25} /></span>
          <div><span className="school-eyebrow">{h.libraryEyebrow}</span><h2>{h.libraryTitle}</h2><p>{h.libraryText}</p></div>
          <Link className="school-button school-button-primary" href={path('/library')}>{h.libraryAction} <ChevronRight size={17} className="flip-rtl" /></Link>
        </div>
        <div className="school-home-book-row">{books.length ? books.map((book) => <Link className="school-home-book" href={path('/library')} key={book.id}><span dir="auto">{book.subject!.grade.name} · {book.subject!.name}</span><strong dir="auto">{book.title}</strong>{book.description && <small dir="auto">{book.description}</small>}</Link>) : <p className="school-home-book-empty">{h.libraryEmpty}</p>}</div>
      </section>
    </SchoolReveal>

    <SchoolReveal>
      <section className="school-contact-band"><div><span className="school-eyebrow">{m.common.schoolNameUpper}</span><h2>{h.connectTitle}</h2></div><PublicContact settings={settings} /></section>
    </SchoolReveal>
  </SchoolSite>;
}
