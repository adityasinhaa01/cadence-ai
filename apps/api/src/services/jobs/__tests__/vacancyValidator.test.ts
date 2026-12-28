import { describe, expect, it } from 'vitest';
import { validateIndividualVacancy } from '../vacancyValidator.js';

describe('Individual Job Vacancy Validator', () => {
  it('rejects the exact invalid aggregation and search-result pages reported', () => {
    expect(
      validateIndividualVacancy({
        title: '58 Work From Home Backend Development Internships',
        url: 'https://internshala.com/internships/work-from-home-backend-development-internships/',
      }).valid
    ).toBe(false);

    expect(
      validateIndividualVacancy({
        title: '37723 Software Engineer Jobs (Dec 2026)',
        url: 'https://www.naukri.com/software-engineer-jobs',
      }).valid
    ).toBe(false);

    expect(
      validateIndividualVacancy({
        title: 'Search Jobs – India – Jobs at Apple',
        url: 'https://jobs.apple.com/en-in/search?location=india-INDC',
      }).valid
    ).toBe(false);
  });

  it('rejects career homepages, blog posts, search query URLs, and closed listings', () => {
    expect(
      validateIndividualVacancy({
        title: 'Careers at Example',
        url: 'https://example.com/careers',
      }).valid
    ).toBe(false);

    expect(
      validateIndividualVacancy({
        title: 'Software Engineer',
        url: 'https://example.com/jobs?q=software+engineer&page=2',
      }).valid
    ).toBe(false);

    expect(
      validateIndividualVacancy({
        title: 'Top 10 Backend Engineer Interview Tips',
        url: 'https://example.com/blog/backend-tips',
      }).valid
    ).toBe(false);

    expect(
      validateIndividualVacancy({
        title: 'Backend Engineer',
        url: 'https://boards.greenhouse.io/acme/jobs/12345',
        description: 'This position is no longer accepting applications.',
      }).valid
    ).toBe(false);
  });

  it('accepts valid individual vacancies including titles with numbers and missing optional metadata', () => {
    expect(
      validateIndividualVacancy({
        title: 'Software Engineer II (2026 Grad)',
        url: 'https://boards.greenhouse.io/acme/jobs/9876543',
      }).valid
    ).toBe(true);

    expect(
      validateIndividualVacancy({
        title: 'SDE 1 - Backend (Node.js)',
        url: 'https://jobs.lever.co/stripe/12345678-1234-1234-1234-1234567890ab',
      }).valid
    ).toBe(true);

    expect(
      validateIndividualVacancy({
        title: '3D Graphics Engineering Intern',
        url: 'https://jobs.ashbyhq.com/example/abcdef12-3456-7890-abcd-ef1234567890',
      }).valid
    ).toBe(true);

    expect(
      validateIndividualVacancy({
        title: 'Full Stack Developer - 2 Years Experience',
        url: 'https://jobs.smartrecruiters.com/Acme/743999123456',
      }).valid
    ).toBe(true);
  });
});
