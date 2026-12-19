// Long-form SEO articles for the USM blog (see BLOG_CAMPAIGN.md for the
// keyword targets and Google Ad Grants plan behind each one).
//
// Rules for anything added here:
//  - Byline is "USM" (org policy: a named author on every post).
//  - Strictly factual. Program numbers come from src/lib/program-fallbacks.ts;
//    outside facts (scholarships, law) link to the primary source. Anything
//    with a deadline or dollar amount tells readers to confirm on the source.
//  - Body uses the Markdown subset in src/components/ArticleBody.tsx.
//    `{{signup}}` on its own line places the mid-article email capture.
//  - Keep slugs short: the signup is tagged `blog:<slug>` (40-char column cap).
import type { NewsPost } from '@/lib/news-fallbacks';

const PUBLISHED = '2026-09-24';

export const blogArticles: NewsPost[] = [
  // ── Wave 1 (Pillars 1–5): Ad Grants long-form posts ──

  // ── Wave 1 / Pillar 1: Scholarships & Paying for College ──
  {
    slug: "sikh-student-fafsa-merit-aid",
    title: "First-Gen Sikh Student Guide to FAFSA, Merit Aid, and Need-Based Grants",
    seoTitle: "First-Gen Sikh Student FAFSA, Merit Aid and Grant Guide | USM",
    author: "USM",
    category: "Student Life",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/pillar-professional.jpg",
    excerpt: "Navigating financial aid as a first-generation Sikh college student can feel overwhelming. Here is a clear step-by-step playbook for FAFSA, CSS Profile, merit aid, and community grants.",
    cta: {
      heading: "Get financial aid and scholarship alerts",
      body: "Join the USM list for curated scholarship deadlines, first-gen college guides, and student funding resources.",
    },
    keywords: [
          "first gen sikh student fafsa guide",
          "college financial aid for sikh students",
          "merit aid tips first generation college",
          "need based college grants sikh students",
          "how to appeal college financial aid",
          "sikh college scholarship and grant guide"
    ],
    markdown: "Paying for college is one of the biggest sources of stress for first-generation Sikh students and their families. Many Sikh parents work long hours in small businesses, trucking, healthcare, or trades and want to support their children, yet nobody ever hands families a plain-English manual on how American college financial aid actually works.\n\nThe good news is that sticker price is rarely what you have to pay. Between federal need-based aid, state grants, institutional merit scholarships, and community awards, students who understand the timeline and paperwork can dramatically reduce out-of-pocket costs without taking on unnecessary debt. This guide walks through every layer of college funding so you can build a smart plan from day one.\n\n## Start with the FAFSA every single year\n\nThe Free Application for Federal Student Aid (FAFSA) is the foundation of almost all need-based aid in the United States. Even if your family thinks their income is too high to qualify, file it anyway. Many universities require a completed FAFSA on file before they will award their own institutional grants, work-study jobs, or even certain merit scholarships.\n\nKeep these practical steps in mind before you sit down with your parents:\n\n- **Create FSA IDs early.** Both the student and any contributing parent need their own StudentAid.gov account before filling out the form. Set these up ahead of time so identity verification does not delay your submission.\n- **Gather tax and business records.** If your family owns a small business, restaurant, convenience store, or independent trucking operation, keep recent federal tax returns and business asset records handy. Always verify current FAFSA asset reporting rules directly on StudentAid.gov, as federal definitions can change from year to year.\n- **Watch state and school priority deadlines.** Federal deadlines stay open for months, but state grant programs and campus financial aid pools often run out of money early. Check each university's priority financial aid date and submit as soon as the form opens.\n\n## Know when the CSS Profile is required\n\nPublic universities usually rely only on the FAFSA, while many selective private colleges also require the CSS Profile through the College Board. The CSS Profile asks deeper questions about household finances, home equity, and family businesses so private institutions can allocate their own grant budgets.\n\nIf your family has complex finances, such as supporting extended relatives, paying high medical bills, or experiencing a recent drop in business income, use the special circumstances section on the CSS Profile and follow up directly with the school's financial aid office. Fee waivers are available for eligible families, so check the College Board website before paying to submit.\n\n## Stack institutional merit aid and state grants\n\nNeed-based aid is only half the equation. Merit aid is awarded for grades, test scores, leadership, community service, or specialized talents, regardless of family income.\n\n- **Apply by Early Action or scholarship priority deadlines.** Many public flagship universities automatically consider students for merit awards only if their application arrives by an early fall deadline.\n- **Look at in-state public honors colleges.** Honors programs at state universities frequently pair lower in-state tuition with dedicated merit stipends, research grants, and housing scholarships.\n- **Search your state higher education agency.** State grants for residents often have separate applications or GPA verification steps beyond the FAFSA. Confirm exact eligibility rules on your state agency's official website.\n\n{{signup}}\n\n## Combine community scholarships and emergency grants\n\nOnce federal, state, and university aid are accounted for, external scholarships can help close the remaining gap for books, housing, or tuition. Start with local organizations, regional Sikh foundations, gurdwaras that offer youth education awards, and national Sikh student scholarships. You can explore USM's curated starting list in our [Sikh scholarships guide](/news/sikh-scholarships), and always confirm current deadlines and award amounts on each sponsor's official page.\n\nIf you are already enrolled in college and hit an unexpected financial shock, such as a family medical emergency, a broken laptop, or a sudden rent shortfall, ask your Dean of Students office about campus emergency grants. Most universities maintain small, fast-turnaround funds that do not need to be repaid, yet first-gen students rarely hear about them unless they ask.\n\n## How to read and appeal your financial aid offer\n\nWhen admission letters arrive in the spring, compare every financial aid package line by line. Separate true gift aid (grants and scholarships you never repay) from loans and work-study. Calculate your net cost at each school by subtracting only grants and scholarships from the total cost of attendance.\n\nIf your top-choice school gave you less aid than you need, or less than a comparable university offered, you can submit a polite financial aid appeal (often called a professional judgment review).\n\n1. **Document concrete changes.** Gather proof if your family's income dropped since the tax year on your FAFSA, if medical expenses rose, or if another sibling entered college.\n2. **Share competing offers respectfully.** If a peer institution offered stronger grant support, send a clear, grateful letter to the financial aid office explaining why their school is your first choice and asking whether they can review your package.\n3. **Ask about outside scholarship displacement.** Before accepting external awards, ask the financial aid office whether outside scholarships reduce your loans and work-study first rather than cutting your university grant.\n\n## Build your support system on campus\n\nNavigating financial aid does not have to be a solo project. Connect with your campus first-generation student center, talk to older students in your [local Sikh Student Association](/ssas), and ask how upperclassmen secured research stipends, resident assistant roles, or departmental scholarships. United Sikh Movement connects a nationwide network of Sikh Student Associations so first-gen students can trade real playbooks instead of guessing alone. If you have questions or want to get connected with student leaders, [reach out to the USM team](/contact).",
  },

  // ── Wave 1 / Pillar 1: Scholarships & Paying for College ──
  {
    slug: "grad-school-funding-sikh-students",
    title: "Funding Grad School as a Sikh Student: Law, Med, MBA, and STEM Fellowships",
    seoTitle: "Funding Grad School for Sikh Students: Fellowships and Aid | USM",
    author: "USM",
    category: "Career Development",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-lsat-prep.jpg",
    excerpt: "Graduate school does not have to mean crushing debt. Learn how Sikh students fund law, medical, MBA, and STEM degrees through fellowships, assistantships, and targeted aid.",
    cta: {
      heading: "Get grad school and fellowship updates",
      body: "Join the USM list for free test-prep cohorts, graduate mentorship, and fellowship guides for Sikh students.",
    },
    keywords: [
          "funding grad school sikh students",
          "law school scholarships first gen students",
          "stem graduate fellowships guide",
          "how to pay for medical school scholarships",
          "mba fellowships for diverse applicants",
          "graduate assistantship funding tips"
    ],
    markdown: "Deciding to pursue a graduate degree is exciting, but the cost of law school, medical school, business school, or a master's program can make any student pause. Many Sikh students feel pressure to either self-fund through family savings or take on massive graduate loans without realizing how different graduate financial aid is from undergraduate aid.\n\nUnlike undergrad, where need-based federal grants do much of the heavy lifting, graduate funding is driven heavily by fellowships, institutional merit scholarships, assistantships, and employer sponsorship. The exact strategy depends on your degree track. This guide breaks down how to fund law, medical, MBA, and STEM graduate programs with clarity and discipline.\n\n## Law school: test scores, merit scholarships, and negotiation\n\nIn law school admissions, institutional merit scholarships are tied closely to your LSAT score and undergraduate GPA. Raising your LSAT score by even a few points can shift your admission package from full tuition to substantial merit support.\n\n- **Invest in high-quality prep without overspending.** Before paying thousands for commercial courses, look at community-led resources. United Sikh Movement and the Sikh Legal Society offer [free LSAT mentoring and prep](/news/free-lsat-mentoring) led by Sikhs who scored in the 97th percentile and above.\n- **Apply broadly across peer schools.** Law schools regularly reconsider scholarship offers when an admitted student shares a stronger offer from a peer institution in the same region or tier.\n- **Watch conditional scholarship clauses.** Always read the fine print before accepting a law school award. Check whether the scholarship requires maintaining a specific class rank or GPA curve, and ask the admissions office what percentage of students retain their award after the first year.\n- **Explore public interest fellowships and LRAPs.** If you plan to work in public defense, civil rights, government, or nonprofit law, check each school's Loan Repayment Assistance Program (LRAP) and public interest fellowships.\n\n## Medical and dental school: service scholarships and fee assistance\n\nMedical and dental schools award fewer pure merit scholarships than law schools, so planning ahead matters even more.\n\n- **Start with application fee waivers.** Both the AAMC Fee Assistance Program (for medical school) and ADEA fee assistance resources (for dental school) help eligible students reduce exam registration and primary application fees. Verify current income thresholds and benefits directly on the AAMC and ADEA websites.\n- **Research service-commitment programs.** Programs such as the National Health Service Corps (NHSC) Scholarship and military Health Professions Scholarship Programs cover tuition and stipends in exchange for practicing in underserved areas or serving after training. Make sure you understand the exact service terms before applying.\n- **Check state public medical schools and institutional need aid.** Attending an in-state public medical school often saves more than any external scholarship. Also check whether your target schools offer institutional need-based grants or dual-degree MD/PhD funding, which typically includes tuition coverage and a research stipend.\n\n{{signup}}\n\n## MBA programs: fellowships, consortiums, and employer tuition\n\nBusiness schools care deeply about leadership trajectory, community impact, and career clarity.\n\n- **Target named fellowships early.** Most top MBA programs automatically consider applicants for merit fellowships if you apply in Round 1 or Round 2. Highlight your community building, SSA leadership, or nonprofit seva clearly in your essays and resume.\n- **Look into mission-aligned fellowship networks.** Organizations such as the Forté Foundation (for women in business), Management Leadership for Tomorrow, and school-specific first-gen fellowships provide both funding and strong recruiting pipelines. Always check current eligibility on each organization's website.\n- **Ask your employer about sponsorship.** Many consulting firms, banks, and large tech companies offer partial or full MBA tuition reimbursement in exchange for returning to the company for a set period after graduation.\n\n## STEM master's and PhD programs: fellowships and assistantships\n\nIf you are pursuing a research-based STEM graduate degree, aim never to pay full sticker price for a PhD, and look closely at funded options for master's degrees.\n\n- **External national fellowships.** Programs like the NSF Graduate Research Fellowship Program (GRFP), GEM Fellowship, and Department of Energy or Department of Defense fellowships fund graduate research and carry strong prestige. Confirm current citizenship, field, and deadline rules on each agency's official website.\n- **Graduate Research Assistantships (GRA) and Teaching Assistantships (GTA).** Email faculty members whose labs match your interests before applying. Securing a GRA or GTA often includes a tuition waiver plus a monthly living stipend.\n- **Paul and Daisy Soros Fellowships for New Americans.** If you are an immigrant or the child of immigrants pursuing full-time graduate study in any field in the United States, review the Paul and Daisy Soros Fellowship eligibility criteria and timeline well before the fall deadline.\n\n## Protect your finances before you enroll\n\nBefore signing any graduate enrollment deposit, build a simple spreadsheet comparing total cost of attendance, guaranteed multi-year gift aid, and realistic starting salaries in your target field. Talk directly with Sikh professionals who have already walked that degree path. Through USM's nationwide network of Sikh Student Associations and alumni mentors, you can ask honest questions about debt, fellowships, and career return on investment before committing. Explore our [Sikh scholarships resource](/news/sikh-scholarships) or [contact USM](/contact) to connect with mentors in your field.",
  },

  // ── Wave 1 / Pillar 2: Careers, Grad School & Workplace Rights ──
  {
    slug: "free-mcat-dat-prep-sikh-premed",
    title: "Free MCAT and DAT Prep and Pre-Med Mentoring Guide for Sikh Students",
    seoTitle: "Free MCAT and DAT Prep and Pre-Med Mentoring Guide | USM",
    author: "USM",
    category: "Career Development",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-lsat-prep.jpg",
    excerpt: "You do not need a multi-thousand-dollar prep course to crush the MCAT or DAT. Here is a practical roadmap of free study resources, study schedules, and Sikh pre-health mentoring.",
    cta: {
      heading: "Connect with Sikh pre-health mentors",
      body: "Join the USM list for pre-med and pre-dental workshops, mentoring announcements, and Sikh student career programs.",
    },
    keywords: [
          "free mcat prep resources for students",
          "free dat study guide pre dental",
          "sikh pre med mentoring network",
          "how to study for mcat without course",
          "pre med timeline college students",
          "first gen pre health student advice"
    ],
    markdown: "Healthcare is one of the most popular career paths among Sikh college students, yet the road to medical or dental school can feel built to filter out anyone without deep pockets or insider connections. Commercial MCAT and DAT prep courses routinely cost thousands of dollars, and many first-generation students burn out trying to juggle organic chemistry, clinical hours, family expectations, and exam prep at the same time.\n\nHere is the honest truth from students who scored well and earned acceptances: expensive live prep courses are optional, not mandatory. What actually moves your score is active practice, disciplined review of your mistakes, and honest guidance from mentors who have already taken the exam. This guide lays out a free and low-cost MCAT and DAT study framework plus practical ways to build your Sikh pre-health support network.\n\n## Start with official fee assistance before buying anything\n\nBefore you spend a dollar on practice exams or question banks, check whether you qualify for official fee assistance.\n\n- **For pre-med students (AAMC Fee Assistance Program):** Eligible applicants receive reduced MCAT registration fees, complimentary access to official AAMC MCAT prep materials, and waived primary AMCAS application fees for a set number of schools. Always verify current household income criteria and benefits directly on the AAMC website before registering.\n- **For pre-dental students (ADEA and ADA resources):** Check the ADA website for DAT partial fee waiver windows, which open on specific dates and are awarded in limited quantities, and review ADEA AADSAS fee assistance guidelines well before your application cycle.\n\n## Build a high-yield free MCAT study stack\n\nYou can cover the entire MCAT content blueprint without buying a commercial course by combining trusted free resources with official practice tests.\n\n- **Content foundation:** The Khan Academy MCAT collection (developed in collaboration with the AAMC) covers biology, biochemistry, chemistry, physics, psychology, and sociology for free. Pair it with open-source community study notes for psychology and sociology terms.\n- **Active recall:** Download Anki, a free spaced-repetition flashcard tool on desktop, and use well-vetted community MCAT decks to lock in amino acids, metabolic pathways, and behavioral science concepts every single day.\n- **Daily reading practice:** For CARS (Critical Analysis and Reasoning Skills), build a daily habit of reading dense humanities and social science passages and practicing timed passage analysis using free daily question portals before transitioning to official AAMC CARS packs.\n- **Official practice exams:** Save your limited budget for official AAMC full-length practice exams and section banks in the final weeks of prep, because nothing matches the exact logic and wording of the real test.\n\n{{signup}}\n\n## Build a focused DAT study stack\n\nThe Dental Admission Test rewards precision, visual speed, and consistent biology and chemistry review.\n\n- **Sciences and Quantitative Reasoning:** Start with free university lecture series, open organic chemistry reaction sheets, and structured biology outlines to build your baseline before paying for any timed test simulator.\n- **Perceptual Ability Test (PAT):** You cannot cram spatial reasoning in the final week. Spend fifteen to twenty minutes every day practicing keyholes, angle ranking, hole punching, and pattern folding using free daily generators so visual accuracy becomes automatic.\n- **Targeted practice tests:** Once content review is solid, focus your budget on timed practice tests that mirror the real exam interface so your pacing on Reading Comprehension and Quantitative Reasoning stays calm under pressure.\n\n## Structure a realistic study timeline\n\nMost students overestimate what they can absorb in a single marathon weekend and underestimate what steady daily work produces over three to four months.\n\n1. **Phase 1: Content and flashcards (first third of your timeline).** Review one to two chapters or video modules per day, make or unlock matching Anki cards, and do light untimed practice questions right away.\n2. **Phase 2: Question banks and error logs (middle third).** Shift heavily toward timed practice blocks. Keep a simple spreadsheet tracking every missed question: why you missed it (content gap, misread the stem, or ran out of time) and what rule prevents repeating that mistake.\n3. **Phase 3: Full-length exams under test-day conditions (final third).** Take full-length practice exams starting at the exact morning start time of your real test, with official break lengths and no phone. Spend the entire next day reviewing every single question, including the ones you guessed right.\n\n## Find Sikh pre-health mentors and clinical experience\n\nTest scores open the door, but meaningful clinical experience, community seva, and thoughtful mentorship carry you through interviews.\n\n- **Lean on your campus SSA and upperclassmen.** Ask seniors in your [local Sikh Student Association](/ssas) which local clinics, free health fairs, or Sikh community health initiatives welcome student volunteers and shadowing.\n- **Tap into national USM programming.** United Sikh Movement connects students across dozens of college campuses with Sikh professionals in healthcare, law, tech, and business through conferences, Sikhi @ Work panels, and mentorship networks. If you are also weighing law or graduate alternatives, see how USM structures [free LSAT mentoring](/news/free-lsat-mentoring).\n- **Prepare for identity-confident interviews.** Carrying your Sikh values and identity into healthcare is a strength, not something to hide. Read our practical guide on [navigating professional interviews with a turban or Sikh identity](/news/turban-job-interview), and [contact the USM team](/contact) if you want to get plugged into upcoming pre-health mentoring sessions.",
  },

  // ── Wave 1 / Pillar 2: Careers, Grad School & Workplace Rights ──
  {
    slug: "sikh-careers-consulting-tech",
    title: "Breaking Into Consulting, Finance, Tech, and Product as a First-Gen Sikh Student",
    seoTitle: "Sikh Student Guide to Consulting, Finance, Tech and Product | USM",
    author: "USM",
    category: "Career Development",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/sync-flyer.jpg",
    excerpt: "Recruiting for consulting, finance, tech, and product runs earlier and faster than most first-gen students expect. Here is the exact playbook to build your network, resume, and interview edge.",
    cta: {
      heading: "Get Sikh career and networking invites",
      body: "Join the USM list for Safal Summit, Sikhi @ Work panels, SYNC networking nights, and student career guides.",
    },
    keywords: [
          "first gen student breaking into consulting",
          "sikh student guide finance tech careers",
          "how to land product management internship",
          "college networking guide first gen students",
          "sikh professionals networking mentorship",
          "recruiting timeline consulting finance tech"
    ],
    markdown: "If you are a first-generation Sikh college student eyeing management consulting, investment banking, corporate finance, software, or product management, you have probably noticed an unwritten truth: recruiting starts much earlier than the career fair suggests, and half the game is knowing how the calendar works.\n\nStudents whose parents already work in corporate offices hear about sophomore diversity programs, coffee chats, and case prep before they even pick a major. First-generation students often find out after applications have already closed. This guide levels the playing field by laying out the recruiting calendar, networking habits, and interview preparation that actually turn applications into offers.\n\n## Understand the recruiting timeline by industry\n\nEach industry runs on its own clock. Knowing when applications open keeps you ahead of the crowd.\n\n- **Finance and investment banking:** Large banks recruit earliest, often opening summer analyst applications more than a year in advance. Freshman and sophomore insight programs, diversity summits, and spring coffee chats frequently feed directly into junior-year internship offers.\n- **Management consulting:** Major consulting firms open internship and full-time applications in late summer and early fall. Spring of sophomore year is the ideal time to attend firm info sessions and start practicing case interviews.\n- **Tech and product management:** Software engineering and APM (Associate Product Manager) internship recruiting ramps up from August through November, with smaller startups and mid-size companies continuing to hire through winter and spring.\n\n## Turn your Sikh community into a warm network\n\nCold-applying through an online portal with zero referrals is the hardest path to an interview. Networking does not mean being fake or transactional; it means having genuine, prepared conversations with people who are a few years ahead of you.\n\n- **Start with alumni and Sikh professionals.** Search LinkedIn for alumni from your university and Sikh professionals working at your target firms. Send a short, respectful note mentioning your shared campus or community connection and asking for fifteen minutes to learn about their path.\n- **Show up to USM career spaces.** United Sikh Movement hosts career-focused gatherings like **SYNC** during SF Tech Week in San Francisco, **Sikhi @ Work** career panels spanning finance, tech, law, marketing, healthcare, and startups, and **Safal Summit** sessions where Sikh students meet founders, operators, and recruiters face to face.\n- **Ask better questions on coffee chats.** Skip questions you could Google in ten seconds. Ask what surprised them most in their first six months, which skills separate strong interns from average ones, and how they prepared for interviews. Always send a brief thank-you note within twenty-four hours.\n\n{{signup}}\n\n## Build a resume that proves impact\n\nRecruiters spend seconds scanning each resume. Whether you are targeting finance, consulting, or product, your resume should fit cleanly on one page and highlight measurable ownership.\n\n- **Translate campus leadership into business language.** Running a Sikh Student Association budget, coordinating a regional conference, or leading a campus Langar drive shows project management, fundraising, logistics, and stakeholder alignment. Frame those roles with concrete actions and outcomes rather than vague descriptions.\n- **Show initiative outside the classroom.** Build a small side project, join a student consulting or investment club, compete in a hackathon like [13Hacks](/news/first-sikh-hackathon-13hacks), or help a local family business modernize its operations or analytics. Real execution stands out immediately on an undergraduate resume.\n- **Tailor keywords honestly.** Mirror the skills listed in the job description, whether that is financial modeling, SQL, user research, or market sizing, while keeping every claim 100 percent accurate.\n\n## Prepare for interviews the right way\n\nDifferent tracks test different muscles, and each one rewards structured practice with a partner.\n\n1. **Consulting (case and fit interviews):** Practice breaking ambiguous business problems into clear structures, doing mental math accurately out loud, and synthesizing a crisp recommendation. Pair up with a classmate or upperclassman to run mock cases instead of only reading case books silently.\n2. **Finance (technicals and deal awareness):** Master accounting fundamentals, how the three financial statements connect, valuation methods, and one recent industry deal or company you can discuss thoughtfully.\n3. **Product and tech (product sense and execution):** Practice diagnosing why a metric dropped, designing a feature for a specific user group, and explaining tradeoffs clearly. If you are pursuing software engineering, pair data structures and algorithms practice with clear communication while coding.\n4. **Behavioral stories (every industry):** Prepare five to six versatile stories using the Situation, Task, Action, Result framework covering leadership, conflict resolution, failure, and working under tight deadlines.\n\n## Bring your whole Sikh identity into the room\n\nMany Sikh students worry about how a turban, kesh, or dietary practices will be perceived in conservative finance or consulting rooms. Remember that your workplace rights are protected, and carrying your identity with quiet confidence is an asset in leadership-driven fields. Before your first superday or final round, read our practical guide on [wearing a turban in a job interview](/news/turban-job-interview).\n\nYou do not have to figure out corporate recruiting alone. Plug into your [campus SSA](/ssas), attend USM career workshops, and [reach out to the USM team](/contact) to connect with mentors who have walked the exact path you are aiming for.",
  },

  // ── Wave 1 / Pillar 3: Tech, Hackathons & Sikh Entrepreneurship ──
  {
    slug: "13hacks-48-hour-hackathon-guide",
    title: "13Hacks 48-Hour Playbook: Team Formation, Building, and Pitching",
    seoTitle: "13Hacks 48-Hour Hackathon Playbook: Build and Pitch | USM",
    author: "USM",
    category: "Hackathons",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-hackathon.jpg",
    excerpt: "Heading to 13Hacks or your next college hackathon? Use this hour-by-hour 48-hour playbook covering team formation, scoping an MVP, working with mentors, and winning Demo Day.",
    cta: {
      heading: "Get notified about the next 13Hacks",
      body: "Join the USM list for early registration, team-building tips, and announcements for upcoming 13Hacks events.",
    },
    keywords: [
          "13hacks hackathon guide",
          "48 hour hackathon playbook college",
          "how to win a college hackathon",
          "hackathon team formation and pitching tips",
          "sikh hackathon uc berkeley 13hacks",
          "how to build hackathon mvp fast"
    ],
    markdown: "When United Sikh Movement launched [13Hacks, the first Sikh hackathon in America](/news/first-sikh-hackathon-13hacks), at UC Berkeley in January 2026, more than 100 builders from 9 states and 30 mentors from tech, startups, product, design, and finance spent a weekend turning rough ideas into real demos. Teams like TruckMind (Venture Track winner), Manshaan AI ($2,000 prize), and DevRamp proved something every student builder should remember: winning a hackathon is less about pulling an all-nighter and more about disciplined execution over 48 hours.\n\nWhether you are registering for the next 13Hacks or walking into your very first college hackathon, this 48-hour playbook walks through how to form a balanced team, scope a project you can actually ship, use mentors well, and deliver a pitch judges remember.\n\n## Hours 0 to 4: form a complementary team and pick a sharp problem\n\nThe biggest mistake teams make on Friday night is stacking four people with the exact same skill set or picking a problem that is too vague to solve in a weekend.\n\n- **Balance your roles.** A strong hackathon team usually blends a builder (frontend or backend), a product or design thinker who owns user flow and slides, and someone focused on problem validation, data, or pitching. If you are a non-CS major, read our companion guide on [doing your first hackathon with no coding experience](/news/first-hackathon-no-coding).\n- **Start with a painful, specific problem.** Instead of saying \"we want to use AI for healthcare,\" narrow down to one clear user and one painful workflow, such as helping an independent trucking dispatcher cut invoice delays or helping first-gen students match with local scholarships.\n- **Lock your scope early.** Write down the single core user journey your demo must show on Sunday. Everything else goes into a \"later\" list.\n\n## Hours 4 to 12: validate with mentors and build the vertical slice\n\nAt 13Hacks, 30 mentors walked the room offering candid feedback on product, engineering, and business models. Too many teams wait until Saturday night to talk to mentors, when it is already too late to pivot.\n\n- **Pitch your one-minute concept to two mentors early.** Ask them two direct questions: \"What is the biggest flaw in this idea?\" and \"If you were judging this on Sunday, what would make you remember it?\"\n- **Build one working vertical slice first.** Do not spend six hours polishing a login screen or signup page. Hardcode sample login data if needed and build the exact core feature that proves your idea works end to end.\n- **Divide work cleanly.** Agree on simple interfaces early so frontend, backend, design, and pitch slides move in parallel without blocking each other.\n\n{{signup}}\n\n## Hours 12 to 32: iterate, cut ruthlessly, and sleep enough to think\n\nSaturday is where projects either come alive or collapse under feature creep.\n\n- **Run a midpoint scope check.** At the halfway mark, test what actually works right now. If a complex integration is eating hours and breaking the build, replace it with a clean, honest workflow that demonstrates the core value without crashing.\n- **Keep your code deployed and backed up.** Commit to Git frequently and deploy early so you are not fighting environment bugs ten minutes before submission.\n- **Protect a few hours of real sleep.** Exhausted builders introduce bugs and stumble during Q and A. Stagger rest or take a real break Saturday night so your brain is sharp for Sunday morning.\n\n## Hours 32 to 44: freeze features and craft a winning pitch\n\nOne of the clearest lessons from 13Hacks came from DevRamp, a first-place team that credited conviction and clarity in the pitch rather than raw code complexity. Judges see dozens of demos in a row; clarity wins.\n\nBuild a tight three-to-five-minute presentation following this arc:\n\n1. **The hook and problem (30 seconds).** Open with a real human story or concrete pain point. Make the judge feel why this matters today.\n2. **The live demo (90 seconds).** Show the working product doing the one thing it does best. Record a short backup screen-capture video of the working flow in case venue Wi-Fi drops.\n3. **Why it works and who wants it (60 seconds).** Explain your technical approach briefly, who the target user is, and why this solution is better than current workarounds.\n4. **What comes next (30 seconds).** Share a grounded next step if the team continues building after the weekend.\n\n## Hours 44 to 48: rehearse out loud and build lasting sangat\n\nPractice your pitch out loud at least three times with a timer. Decide in advance who answers technical questions, who answers market questions, and who transitions between slides and the live demo.\n\nMost importantly, remember that the trophy is only a fraction of what you take home from 13Hacks. Trade LinkedIn profiles with mentors, stay in touch with the builders at neighboring tables, and follow up with judges who gave sharp feedback. Hackathons are where co-founders, internships, and lifelong friendships start. Want to be first in line when USM announces the next 13Hacks or tech networking event? Join our list above or [connect with the USM team](/contact).",
  },

  // ── Wave 1 / Pillar 3: Tech, Hackathons & Sikh Entrepreneurship ──
  {
    slug: "ai-cs-career-roadmap-college",
    title: "AI and Computer Science Career Roadmap for Sikh College Students",
    seoTitle: "AI and Computer Science Career Roadmap for College Students | USM",
    author: "USM",
    category: "Career Development",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-hackathon.jpg",
    excerpt: "The tech market has changed fast in the AI era. Here is a practical year-by-year roadmap for Sikh CS, data science, and engineering students to build real projects and land internships.",
    cta: {
      heading: "Get Sikh tech and hackathon updates",
      body: "Join the USM list for 13Hacks, SYNC networking nights, AI builder workshops, and Sikh tech mentorship.",
    },
    keywords: [
          "ai computer science career roadmap college",
          "how to land software engineering internship",
          "cs student portfolio projects ai",
          "sikh tech community college students",
          "entry level ai engineering skills college",
          "tech networking for college students"
    ],
    markdown: "Computer science and AI are still some of the highest-leverage degrees a college student can earn, but the old playbook of memorizing textbook syntax and waiting for the campus career fair no longer works on its own. Entry-level hiring has become more selective, and companies increasingly expect students to ship real software, understand how modern AI tools fit into production systems, and communicate clearly about engineering tradeoffs.\n\nWhether you are a freshman writing your first Python script or a junior preparing for technical interviews, this roadmap breaks down what actually matters across coursework, portfolio projects, internships, and community networking.\n\n## Year 1 and Year 2: master fundamentals and ship small, real software\n\nDo not let AI coding assistants trick you into skipping computer science fundamentals. Engineers who understand how memory, networks, databases, and algorithms actually work under the hood use AI tools far more effectively than people who blindly paste code they cannot debug.\n\n- **Lock in core CS classes.** Focus deeply on Data Structures and Algorithms, Computer Systems, Databases, and discrete math or probability. These classes power both technical interviews and real-world debugging.\n- **Build two or three deployed projects.** Skip generic tutorial clones like a basic to-do app. Build software that solves a real problem for people you know: an event check-in tool for your campus Sikh Student Association, an automated invoice helper for a family business, or an open-source utility you actually use. Put the code on GitHub with a crisp README and a live link.\n- **Compete in hackathons early.** Events like [13Hacks, USM's Sikh hackathon](/news/first-sikh-hackathon-13hacks), force you to scope an MVP, collaborate under pressure, and demo in front of experienced engineers and founders in a single weekend.\n\n## Learn practical AI engineering skills alongside software fundamentals\n\nMost college students who say they want to work in AI do not actually need a PhD in theoretical machine learning. There are two distinct tracks in industry today, and knowing which one fits you saves months of unfocused studying.\n\n- **Applied AI and software engineering:** Building reliable applications on top of modern models, including API integration, structured outputs, retrieval pipelines, evaluation harnesses, latency optimization, and full-stack product engineering. Strong software engineering fundamentals plus hands-on deployment skills open the most doors for undergraduates.\n- **Machine learning research and data science:** Focusing on linear algebra, statistics, model training, experimentation, and research papers. If this track excites you, email professors on your campus early to join an undergraduate research lab.\n\n{{signup}}\n\n## Year 2 and Year 3: build an internship recruiting engine\n\nLanding a software engineering, data, or AI internship requires treating recruiting like a two-credit class starting in late summer.\n\n1. **Polish a scannable technical resume.** Keep it to one page. List languages and frameworks cleanly, and write project bullets that explain what you built, what technical challenge you solved, and how real users or tests verified it.\n2. **Practice technical interviews consistently.** Instead of cramming hundreds of random problems in a week, study core algorithm patterns (arrays, hash maps, trees, graphs, dynamic programming, sliding windows) steadily over a few months. Practice talking through your thought process out loud with a friend.\n3. **Apply wide, including startups and mid-size firms.** Big tech companies attract massive applicant pools, while fast-growing startups, healthcare tech companies, logistics platforms, and mid-size engineering teams often give interns far more real ownership and faster interview loops.\n\n## Build your Sikh tech network before you need a referral\n\nSome of the best opportunities in software and startups never get posted on public job boards; they move through trusted engineers and founders.\n\n- **Show up where Sikh builders gather.** United Sikh Movement hosts tech-centered spaces including [13Hacks](/news/first-sikh-hackathon-13hacks) and **SYNC** during SF Tech Week in San Francisco, where Sikh students meet founders, engineers, investors, and operators face to face.\n- **Reach out thoughtfully to alumni.** When messaging a Sikh engineer on LinkedIn, keep it brief, reference a specific project or career step you admire, and ask a focused question rather than leading with \"can you refer me.\"\n- **Give back as you grow.** Help younger students in your [campus SSA](/ssas) debug resumes or run a campus coding workshop. Teaching strengthens your own technical clarity and builds the kind of reputation that follows you into your career.\n\n## Stay grounded while building fast\n\nTech moves quickly, and it is easy to compare yourself to classmates posting internship announcements online. Focus on steady weekly shipping, strong fundamentals, and genuine relationships. If you are also exploring product management, consulting, or finance alongside engineering, read our [guide to breaking into consulting, finance, tech, and product](/news/sikh-careers-consulting-tech), or [contact USM](/contact) to get plugged into upcoming Sikh tech events.",
  },

  // ── Wave 1 / Pillar 4: College Life & Running an SSA ──
  {
    slug: "first-year-ssa-funding-playbook",
    title: "First-Year SSA Playbook: Constitution, University Funding, and Board Roles",
    seoTitle: "First-Year SSA Playbook: Constitution, Funding and Board Roles | USM",
    author: "USM",
    category: "Student Life",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-leadership-retreat.jpg",
    excerpt: "Launching or rebuilding a Sikh Student Association on campus? Follow this practical first-year playbook for writing a constitution, unlocking student government funding, and structuring board roles.",
    cta: {
      heading: "Get SSA leader playbooks and invites",
      body: "Join the USM list for SSA board retreats, chapter funding tips, and national Sikh student organizing resources.",
    },
    keywords: [
          "how to start a sikh student association",
          "ssa constitution template college",
          "student organization university funding guide",
          "sikh student association board roles",
          "first year college club playbook",
          "run a sikh student association campus"
    ],
    markdown: "Starting or reviving a Sikh Student Association (SSA) on your college campus is one of the most rewarding things you can do as an undergraduate. For many students who arrive on campus knowing zero other Sikhs, walking into an SSA meeting is the moment college starts feeling like home.\n\nAt the same time, running a recognized student organization involves real university paperwork: constitutions, faculty advisors, student government budgets, and room reservations. When new boards try to invent everything from scratch, burnout hits fast. This first-year playbook distills what works across United Sikh Movement's nationwide network of Sikh Student Associations so your chapter starts organized and lasts long after you graduate.\n\n## Step 1: secure university recognition and write a clean constitution\n\nEvery university's Student Activities or Campus Life office has a checklist for new student organizations. Usually you need a handful of founding student members, a faculty or staff advisor, and a written constitution.\n\nKeep your SSA constitution clear, practical, and easy for future boards to follow:\n\n- **Mission statement:** Ground your chapter in welcoming all students to learn about Sikhi, build community (sangat), serve campus and local neighbors (seva), and support student growth. Make sure your membership clause satisfies university nondiscrimination policies so recognition goes through smoothly.\n- **Officer titles and duties:** Define who chairs meetings, who handles university finances, who manages event logistics, and who runs communications.\n- **Elections and transition:** Write down when annual elections happen (ideally mid-spring, not finals week) and require outgoing officers to hand over passwords, budget records, and vendor contacts before summer break.\n- **Faculty advisor:** Look for a supportive professor or campus staff member in religious studies, South Asian studies, engineering, student affairs, or multicultural life. An advisor does not need to be Sikh; they just need to care about students and sign university forms reliably.\n\n## Step 2: unlock university funding instead of paying out of pocket\n\nOne of the biggest rookie mistakes new SSA boards make is funding pizza, chai, and supplies out of their own pockets. Almost every college allocates student activity fees to recognized clubs.\n\n- **Learn the Student Government (ASG/SGA) funding calendar.** Most student governments have strict deadlines for semester budgets or per-event funding requests, often weeks before the event date. Put every funding deadline on a shared board calendar on day one.\n- **Tap multicultural and interfaith campus funds.** Beyond general student government, check your Office of Multicultural Affairs, Interfaith Center, Student Life Programming Board, and academic departments for co-sponsorship grants, especially for educational events like Sikh Awareness Month or Langar on Campus.\n- **Partner with your local gurdwara thoughtfully.** Local gurdwaras and Sikh families love supporting college youth when asked respectfully and well in advance. Share a clear event flyer, thank donors publicly, and invite community elders to attend when appropriate.\n\n{{signup}}\n\n## Step 3: structure lean, accountable board roles\n\nIn year one, a smaller, committed board of four to six students beats a bloated board of fifteen where nobody knows who owns what.\n\n- **President:** Sets the semester vision, runs crisp weekly board meetings, manages the relationship with the university advisor, and connects with neighboring SSAs and USM regional coordinators.\n- **Vice President / Operations:** Owns room bookings, campus event forms, food permits, and day-of run-of-show checklists.\n- **Treasurer:** Tracks every receipt, submits student government budget proposals, manages reimbursements, and keeps the club bank or campus account clean.\n- **Marketing and Outreach:** Runs the Instagram page, designs flyers, manages the chapter email list or GroupMe, and coordinates tabling during freshman orientation and club fairs.\n- **Seva and Programming Chair:** Plans campus service projects, educational workshops, and social mixers so events stay balanced across Simran, Seva, Sangat, and Academics.\n\n## Step 4: nail your first semester rhythm\n\nYou do not need twenty events to build a thriving SSA. Aim for consistency over exhaustion:\n\n1. **Club fair tabling with an easy signup QR code.** Collect names, emails, and phone numbers on a simple form and message new signups within forty-eight hours.\n2. **One low-pressure welcome social in Week 2 or 3.** Chai, samosas, and icebreakers get freshmen in the door far better than a stiff lecture.\n3. **One signature campus event per semester.** Pick one flagship event, such as Turban Day, Langar on Campus, or an inter-SSA mixer, and execute it well.\n4. **Biweekly or monthly study nights and discussions.** Consistent low-budget touchpoints keep members connected between big events.\n\n## You do not have to build alone\n\nUnited Sikh Movement exists so no SSA board has to operate as an island. Across USM's leadership retreats, 65+ participants from 18 SSAs came together to share organizing systems, and 95% said they felt more confident leading their chapter afterward, backed by a national network of 120+ board members trading playbooks in real time.\n\nIf you are starting a chapter from scratch, visit our [Start an SSA page](/start-an-ssa), check our [national SSA directory](/ssas) to connect with nearby campuses, or [reach out to the USM team](/contact) for hands-on support.",
  },

  // ── Wave 1 / Pillar 4: College Life & Running an SSA ──
  {
    slug: "ssa-campus-event-ideas-guide",
    title: "12 High-Impact SSA Event Ideas: Langar on Campus, Turban Day, and Inter-SSA Collabs",
    seoTitle: "12 High-Impact Sikh Student Association Event Ideas | USM",
    author: "USM",
    category: "Student Life",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-national-conference.jpg",
    excerpt: "Need fresh, proven event ideas for your Sikh Student Association? Here are 12 high-impact campus events spanning seva, education, social sangat, and inter-SSA collaborations.",
    cta: {
      heading: "Get SSA event toolkits and ideas",
      body: "Join the USM list for campus event guides, regional SSA conference updates, and chapter collaboration resources.",
    },
    keywords: [
          "sikh student association event ideas",
          "how to host langar on campus",
          "turban day college campus guide",
          "sikh awareness month campus events",
          "inter ssa collaboration ideas",
          "college ssa programming calendar"
    ],
    markdown: "Every Sikh Student Association board hits the same question at the start of each semester: what events will actually bring Sikh students together, educate the broader campus, and avoid burning out our officers?\n\nThe strongest campus chapters build a balanced semester calendar across four pillars: Simran (spirituality), Seva (service), Sangat (community), and Academics or career growth. Below are 12 proven, high-impact SSA event ideas you can adapt to a big state university or a brand-new chapter of ten students.\n\n## Flagship campus-wide events (high visibility and education)\n\n### 1. Langar on Campus\nServing a free, warm vegetarian meal in a central campus quad is one of the most welcoming ways to share Sikh values of equality and community service. Coordinate early with university dining or environmental health offices on food-handling permits, partner with a local gurdwara or approved caterer, and set up simple poster boards explaining the tradition of Langar so classmates learn while they eat.\n\n### 2. Turban Day (Dastar Tying)\nSet up a booth on a busy campus walkway with mirrors, freshly ironed dastars, and friendly volunteers ready to tie turbans on classmates who want to learn. Pair the experience with short conversation cards explaining why Sikhs wear the turban, what it represents, and how Sikh students practice their identity on campus.\n\n### 3. Sikh Awareness Month speaker panel or gallery walk\nCo-sponsor an evening panel or daytime photo exhibition with your university's multicultural center or religious studies department. Feature local Sikh community leaders, civil rights advocates, or professors discussing Sikh history, diaspora contributions, and everyday campus inclusion.\n\n### 4. Cha and Charcha (Chai and Conversation)\nHost an open, welcoming evening with fresh chai and light snacks centered on one honest discussion topic, such as balancing family expectations with your major, navigating college as a Sikh student, or reflecting on a short passage of Sikh history.\n\n{{signup}}\n\n## Seva and community service events\n\n### 5. Campus and neighborhood food or hygiene kit packing\nReserve a student union room, play uplifting music, and invite both SSA members and non-Sikh classmates to assemble care kits or nonperishable food bags for a local shelter. Hands-on seva events are easy to fund through university service grants and immediately bond new members.\n\n### 6. Local gurdwara carpool and seva morning\nMany freshmen without cars miss visiting the gurdwara after moving away from home. Organize a Saturday or Sunday morning carpool from the dorms to the nearest gurdwara for kirtan, Langar seva, and lunch together afterward.\n\n### 7. High school Sikh youth college prep workshop\nPartner with a nearby gurdwara or Khalsa school to host a free weekend workshop where your college SSA members review college essays, explain FAFSA basics, and answer honest questions from Sikh high schoolers and parents.\n\n## Sangat and social events (low friction, high retention)\n\n### 8. Welcome Week samosa and games night\nKeep your first event of the term effortless and welcoming. Board games, trivia, chai, and samosas give shy freshmen an easy way to meet upperclassmen without feeling put on the spot.\n\n### 9. Finals week study jam with late-night chai\nBook a quiet library group room or student lounge during midterms or finals, bring snacks and tea, and turn solo stress into shared momentum. Academic support nights show parents and university advisors that your SSA invests in student success.\n\n### 10. Intramural sports team or weekend hike\nSign up an SSA intramural basketball, volleyball, or soccer team, or organize a morning hike at a nearby park. Active outdoor socials bring in students who might not normally attend evening meetings.\n\n## Career and inter-SSA collaboration events\n\n### 11. Sikh alumni career night and resume review\nInvite four or five local Sikh professionals across healthcare, engineering, law, finance, and entrepreneurship for a candid Q and A followed by small-group resume reviews. Students walk away with real mentors, and alumni love staying connected to campus life.\n\n### 12. Regional inter-SSA mixer or conference carpool\nYou do not have to host every big event alone. Partner with two or three SSAs within driving distance for a joint dinner, regional seva day, or carpool to a USM Inter-SSA Conference (last year's series brought together 300+ students across three regions and 23 speakers).\n\n## Make every event easier to run\n\nStart small, pick three or four events you can execute with care, and document your checklists for next year's board. If you are building your chapter's foundation, pair this list with our [First-Year SSA Constitution and Funding Playbook](/news/first-year-ssa-funding-playbook), explore nearby chapters in the [USM SSA directory](/ssas), or [contact USM](/contact) to coordinate regional collaborations.",
  },

  // ── Wave 1 / Pillar 5: Retreats, Camps & Diaspora Seva ──
  {
    slug: "sikh-summer-camps-retreats-guide",
    title: "Camp Kudrat and North America Sikh Summer Retreats Guide for College Students",
    seoTitle: "Camp Kudrat and Sikh Summer Retreats Guide for College Students | USM",
    author: "USM",
    category: "Student Life",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-camp-kudrat.jpg",
    excerpt: "Looking for a Sikh summer camp or college retreat in North America? Learn what happens at USM's Camp Kudrat, how to choose the right Sikh retreat, and how to prepare.",
    cta: {
      heading: "Get Camp Kudrat and retreat alerts",
      body: "Join the USM list for early registration announcements for Camp Kudrat, leadership retreats, and regional conferences.",
    },
    keywords: [
          "sikh summer camps north america college",
          "camp kudrat united sikh movement",
          "sikh youth retreat college students",
          "sikh spiritual retreat young adults",
          "what to expect at a sikh camp",
          "sikh leadership retreats for students"
    ],
    markdown: "During the academic year, college life moves at full speed: midterms, internship applications, part-time jobs, and endless notifications. By the time summer or a semester break arrives, many Sikh college students realize they crave something deeper than another networking mixer: a few quiet days in nature with genuine sangat, honest conversations, and space to reconnect with Sikhi without distractions.\n\nThat is exactly why Sikh summer camps and young-adult retreats across North America have become defining experiences for so many students. Whether you grew up attending Gurmat camps as a kid or have never been to a Sikh retreat in your life, this guide explains what to expect at USM's **Camp Kudrat**, how to choose the right North American Sikh retreat for your stage of life, and how to prepare so you get the most out of the weekend.\n\n## What makes Camp Kudrat different\n\n**Camp Kudrat** is United Sikh Movement's annual Sikhi retreat in nature, built specifically for college-aged Sikh youth and young adults. The heart of Camp Kudrat is simple and intentional: phones go away, nature slows everything down, and sangat takes center stage.\n\nWhile exact schedules vary by year and location, a typical Camp Kudrat experience centers on four elements:\n\n- **Morning and evening sangat:** Starting the day together with nitnem and kirtan in an outdoor or retreat-lodge setting, welcoming both lifelong practitioners and students who are just learning to build a daily routine.\n- **Honest, practical workshops:** Small-group discussions led by approachable facilitators covering everyday topics like grounding your identity in college, carrying Sikh values into demanding careers, mental resilience, and building meaningful community.\n- **Outdoor activities and shared meals:** Hiking, campfires, team games, and cooking or serving Langar together, which turns strangers from different universities into close friends within twenty-four hours.\n- **Real digital detox:** Stepping away from social media, emails, and campus noise for a few days so you can actually listen, reflect, and rest.\n\n## Types of Sikh camps and retreats across North America\n\nBeyond Camp Kudrat, North America has a rich ecosystem of Sikh camps and retreats across the United States and Canada. Because dates, age ranges, and registration windows shift every year, always confirm current details on each organizer's official website. Broadly, college students and young adults look for three formats:\n\n1. **Young-adult spiritual and nature retreats:** Multi-day retreats (like Camp Kudrat and regional Gurmat retreats) designed for ages 18 and up, focused on reflection, kirtan, discussions, and unplugging in nature.\n2. **SSA leadership retreats and conferences:** Weekend gatherings focused on equipping campus leaders. USM's regional leadership retreats have brought together 65+ participants from 18 SSAs (with 95% reporting stronger confidence leading their chapter afterward), alongside Inter-SSA Conferences that unite hundreds of students across regions.\n3. **Counselor and sevadaar roles at youth camps:** If you loved Sikh youth camps growing up, volunteering as a cabin counselor or workshop facilitator at a local summer Gurmat camp is one of the best ways to practice seva while mentoring younger Sikh kids.\n\n\n{{signup}}\n\n## Common worries first-time attendees have (and the honest reality)\n\nMany college students hesitate to sign up for a Sikh retreat because of the same three myths:\n\n- **\"I do not know enough about Sikhi to fit in.\"** Every strong Sikh young-adult retreat welcomes students at every point in their journey. Asking honest questions is encouraged, never judged.\n- **\"I do not know anyone going.\"** A large share of attendees register solo. Shared cabins, small discussion circles, and group seva make it easy to meet people within the first hour.\n- **\"I might not be able to afford registration or travel.\"** Always check whether the retreat offers early-bird tiers, student stipends, or regional carpools through campus SSAs. Never let cost stop you from reaching out to organizers privately to ask about support.\n\n## How to prepare for your first Sikh retreat\n\nOnce you register, a little preparation makes the experience smoother from start to finish:\n\n- **Pack thoughtfully for nature and divaan:** Bring modest, comfortable clothing for sitting on the floor during kirtan, layers for cool mornings or evenings outdoors, sturdy walking shoes, a reusable water bottle, and a notebook and pen for reflections.\n- **Coordinate carpools early:** Ask your [campus Sikh Student Association](/ssas) or regional group chat who else is heading to the retreat so you can split gas and arrive together.\n- **Come with one clear intention:** Before you put your phone away, write down one question you want to sit with over the weekend, whether it is about your personal routine, your career direction, or the friendships you want to build back on campus.\n- **Plan one small habit to bring home:** The best part of any Sikh retreat is what survives Monday morning. Pick one simple anchor before you leave camp, like a weekly kirtan playlist walk, a Sunday gurdwara visit with new friends, or showing up consistently to your campus SSA, so the sangat stays with you all semester.\n\n## Stay in the loop for the next retreat\n\nRetreat spots fill quickly once registration opens, and USM announces Camp Kudrat, regional leadership retreats, and Inter-SSA Conferences to our email list first. Join the list above, read more about [how USM supports Sikh students nationwide](/news/what-is-united-sikh-movement), or [contact our volunteer team](/contact) if you have questions about attending or volunteering.",
  },

  // ── Wave 1 / Pillar 5: Retreats, Camps & Diaspora Seva ──
  {
    slug: "khudrang-roots-diaspora-seva",
    title: "Khudrang Roots and Diaspora Seva: Serving Locally and in Punjab as a College Student",
    seoTitle: "Khudrang Roots and Diaspora Seva Guide for Sikh Students | USM",
    author: "USM",
    category: "Activism & News",
    publishedAt: "2026-12-19",
    coverImageUrl: "/photos/prog-khudrang-roots.jpg",
    excerpt: "Want to turn Sikh values of seva into real, sustainable impact on campus, in your home city, and in Punjab? Explore USM's Khudrang Roots approach and ethical diaspora seva principles.",
    cta: {
      heading: "Join USM seva and Khudrang Roots updates",
      body: "Get updates on Khudrang Roots, campus seva drives, and diaspora community service projects from USM.",
    },
    keywords: [
          "khudrang roots united sikh movement",
          "sikh diaspora seva punjab college students",
          "sikh community service ideas college",
          "ethical volunteer trips punjab students",
          "how to organize campus seva project",
          "seva and heritage programs sikh youth"
    ],
    markdown: "For Sikh college students growing up in the diaspora, seva (selfless service) is one of the first values we learn at the gurdwara, yet it is often the hardest value to practice consistently once we leave home for college. Between classes, jobs, and living miles from family, many students want to serve both their local campus communities and their ancestral roots in Punjab, without falling into shallow, one-off charity.\n\nThrough initiatives like **Khudrang Roots** and campus-level seva across United Sikh Movement's nationwide network of Sikh Student Associations, Sikh youth are rethinking what thoughtful, lasting diaspora service looks like. This guide lays out practical principles for ethical seva, how to run meaningful service projects right where you live, and how to engage with heritage and service initiatives connected to Punjab responsibly.\n\n## What Khudrang Roots represents\n\n**Khudrang Roots** reflects a simple conviction at the heart of USM: staying connected to your heritage and serving your community belong together. For diaspora youth, reconnecting with Punjabi language, Sikh heritage, and grassroots community work in Punjab is not about nostalgia or photo ops. It is about humility, listening closely to local communities, and building long-term partnerships that outlast any single trip or semester.\n\nWhether you participate in a formal heritage and seva initiative or organize a local service project through your campus SSA, the same core mindset applies: show up to learn first, serve alongside local leaders rather than above them, and focus on dignity and sustainability.\n\n## Four principles of ethical diaspora seva\n\nGood intentions are not enough on their own. Before launching a campus fundraiser or joining a service trip to Punjab, run your plans through four practical checks:\n\n- **Listen to local needs before designing solutions.** Whether you are serving unhoused neighbors two blocks from your university or supporting a grassroots education or health initiative in Punjab, ask local organizers what they actually need instead of assuming from afar.\n- **Prioritize continuity over one-day spectacle.** One well-coordinated monthly food drive or a recurring tutoring partnership creates far more trust than an unannounced one-time drop-off.\n- **Practice transparency with every donated dollar.** If your SSA raises funds for a local shelter or a vetted nonprofit working in Punjab, verify the recipient organization's registration, track every receipt openly, and share a clear post-event impact summary with everyone who contributed.\n- **Center dignity, never self-promotion.** Take photos respectfully and only with consent. Seva is about uplifting the community, not turning someone else's hardship into a resume bullet or social media highlight reel.\n\n{{signup}}\n\n## High-impact local seva projects you can start on campus this semester\n\nYou do not need a plane ticket to make a measurable difference. Some of the most impactful seva happens within five miles of your dorm:\n\n1. **Partnered Langar and hot meal distribution:** Coordinate with established campus food pantries or local soup kitchens to cook and serve nutritious vegetarian meals consistently throughout the semester.\n2. **Free youth tutoring and college-prep mentoring:** Many Sikh and immigrant families in your university's surrounding city have high schoolers navigating SATs, college essays, and FAFSA for the first time. A weekly SSA tutoring hour costs nothing and changes trajectories.\n3. **Senior and community tech-literacy clinics:** Host a Saturday afternoon at a local gurdwara helping elders navigate healthcare portals, smartphone safety, scam prevention, and translation tools.\n4. **Civic and campus inclusion advocacy:** After moments of bias or hate crimes affecting Sikh students, USM and partner SSAs have mobilized university administrators and campus police toward practical Sikh awareness trainings. Advocacy that makes campuses safer for younger students is a vital form of seva.\n\n## Engaging with Punjab heritage and service thoughtfully\n\nIf you are planning to visit Punjab during a summer or winter break, or hoping to join a structured diaspora heritage and seva cohort, prepare with care:\n\n- **Vet grassroots partners thoroughly.** Look for transparent, locally led organizations in Punjab working on education, clean water, rural healthcare, environmental stewardship, or youth mentorship, and verify their track record before donating or volunteering.\n- **Invest in language and cultural humility.** Even basic conversational Punjabi and a willingness to listen patiently to village elders, teachers, and local volunteers deepen your understanding far more than arriving with rigid assumptions.\n- **Bring the lessons back home.** The real measure of a heritage or seva experience is how you live once you return to your university: how you treat classmates, how you show up for your campus SSA, and how you steward your future career skills in service of others.\n\n## Get involved with USM's seva network\n\nSeva is always stronger when done in sangat. Explore how chapters across the country are organizing service and campus events in our [12 High-Impact SSA Event Ideas guide](/news/ssa-campus-event-ideas-guide), find your campus chapter in the [USM SSA directory](/ssas), or [contact the USM team](/contact) to stay connected with Khudrang Roots and upcoming diaspora seva initiatives.",
  },

  // ── 1. Event: West Coast Conference (time-sensitive, lead Ad Grants campaign) ──
  {
    slug: 'west-coast-sikh-conference-2026',
    title: 'The 13th Annual USM Conference Is Coming to USC: November 6–8, 2026',
    seoTitle: 'Sikh Student Conference 2026 at USC, Nov 6 to 8 | USM',
    author: 'USM',
    category: 'Events',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/prog-national-conference.jpg',
    excerpt:
      "Three days of speakers, workshops, and sangat with Sikh students from across the country, hosted at the University of Southern California. Here's what to expect and how to register.",
    cta: {
      heading: 'Get conference updates first',
      body: 'Speaker announcements and schedule updates go to the list before anywhere else.',
    },
    markdown: `
If you are a Sikh college student on the West Coast (or willing to fly in), there is one weekend this fall worth blocking off: **November 6–8, 2026**, when United Sikh Movement brings its 13th annual conference to the **University of Southern California** in Los Angeles.

This is the conference USM has been running, in one form or another, since a few students first got Southern California SSAs in a room together. Today it is where students from across the country come to hear from speakers, learn in workshops, and find sangat beyond their own campus.

[Register for the West Coast Conference →](/west-coast-conference)

## What happens at the conference

The weekend is built around three things:

- **Speakers who have walked the path.** Sikh professionals, founders, and community leaders who talk honestly about careers, identity, and what they wish they had known at your age.
- **Workshops you actually use.** Practical sessions you can take back to your classes, your career search, and your SSA.
- **Sangat.** Three days with Sikh students who get it — the part people remember most.

Last year's Inter-SSA Conferences brought together **300+ students across three regions** (110 on the West Coast alone) and **23 speakers**. The West Coast Conference is the flagship of that series.

## Who should come

- **Any Sikh college student.** You do not need to be on an SSA board, and your campus does not need to have an SSA at all.
- **SSA board members** who want to trade playbooks with chapters that have already figured out the thing you are stuck on.
- **Students who feel a little disconnected** from Sikhi or from the Sikh community on campus.

{{signup}}

## Pricing and housing

Tickets are tiered: **the earlier you register, the less you pay**, and prices step up as the event gets closer. If you are arranging your own housing, there is a lower **no-hotel ticket** available the whole time. The current price is always shown on the [conference page](/west-coast-conference).

## Why a Sikh student conference matters

![Students from SSAs across the country at a USM Inter-SSA Conference](/photos/prog-national-conference.jpg "A USM Inter-SSA Conference.")

Most Sikh students are one of a handful of Sikhs in their lecture hall, their internship, or their dorm. That is not a problem to fix, but it does mean that the conversations that matter most — how to carry your Sikhi into a demanding career, how to keep your kes in a field where no one else does, how to lead an SSA without burning out — often happen alone.

A conference puts those conversations in one room, with students from other schools and Sikh professionals who have been through them. That is also why USM exists: [we are the largest Sikh student network in America](/news/what-is-united-sikh-movement), with 43 SSAs, and the conference is where the whole network shows up at once.

## How to register

1. Go to the [West Coast Conference page](/west-coast-conference).
2. Fill out the registration form (it takes a few minutes).
3. Read the media consent and liability waiver on that page before the event.

Questions about the weekend? [Contact the USM team](/contact) — we are all volunteers and former students ourselves, and we are happy to help.
`,
  },

  // ── 2. Event: SYNC at SF Tech Week ──
  {
    slug: 'sync-sikh-sf-tech-week',
    title: 'SYNC: The Only Sikh Space at SF Tech Week (October 6, San Francisco)',
    seoTitle: 'SYNC: Sikh Tech Networking at SF Tech Week 2026',
    author: 'USM',
    category: 'Events',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/sync-flyer.jpg',
    excerpt:
      'One evening, one room: Sikh founders, engineers, investors, operators, and students meeting the Bay Area tech ecosystem during SF Tech Week. October 6, 6–9 PM.',
    cta: {
      heading: 'Get invited to the next SYNC',
      body: 'Join the list to hear about future Sikh tech and founder events.',
    },
    markdown: `
What if one evening could introduce you to the people, ideas, and connections you didn't know you were missing?

That is the idea behind **SYNC**, a new event from United Sikh Movement and the **only Sikh space during SF Tech Week**, one of the Bay Area's biggest gatherings of builders, founders, investors, and innovators.

- **When:** Tuesday, October 6, 2026 · 6–9 PM
- **Where:** San Francisco
- **Who:** Founders, engineers, investors, operators, students, creatives — and anyone curious about what is being built next
- **Featuring:** Apple, NVIDIA, Meta, Mercor, and more

[RSVP for SYNC →](https://lnkd.in/gpepHJ3D)

## Why a Sikh space at SF Tech Week?

SF Tech Week fills the city with hundreds of events. Plenty of them are great. But if you are Sikh, you know the feeling of walking into a room where you are the only one with a dastar, or the only one who knows what langar is, and spending the first half hour explaining yourself before you get to talk about what you are building.

SYNC flips that. For one evening, the Sikh community meets the tech ecosystem on its own terms.

## More than networking

SYNC is inspired by **sangat** — the Sikh idea that who you surround yourself with shapes who you become. So the goal is not to swap LinkedIn profiles and leave. It is to be in a room with people who are building, creating, investing, and thinking about what comes next, and to know you are part of a community doing it together.

Expect:

- **Conversations across career stages.** Students next to founders; engineers next to investors.
- **Collaboration.** Co-founders, first hires, mentors, and advisors have all been found at smaller events than this.
- **Community.** A room where your identity is the starting point, not the thing you have to explain.

{{signup}}

## Where SYNC comes from

SYNC grows out of the same belief behind [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks): Sikh students and professionals do their best work in spaces that are both **values-driven and opportunity-rich**. At 13Hacks, that meant a weekend where students formed teams, learned from mentors across tech and startups, and pitched real products — including [TruckMind, a startup that won the Venture Track](/news/first-sikh-hackathon-13hacks).

SYNC takes that energy to the professional side of the Bay Area.

## Who should come

- **Founders and early employees** looking for talent, collaborators, or people who understand the path.
- **Engineers, PMs, designers, and operators** who want to meet Sikhs across the industry.
- **Investors** who want to meet the next generation of Sikh builders.
- **Students** who want to see what is possible, and meet people who will pick up the phone later.

This is the first one. [RSVP here](https://lnkd.in/gpepHJ3D).

![SYNC: SF Tech Week Networking Night, hosted by United Sikh Movement, featuring Apple, NVIDIA, Meta, Mercor, and more](/photos/sync-flyer.jpg "SYNC: SF Tech Week Networking Night, hosted by United Sikh Movement.")
`,
  },

  // ── 3. First Sikh hackathon + TruckMind ──
  {
    slug: 'first-sikh-hackathon-13hacks',
    title: 'Inside 13Hacks, the First Sikh Hackathon — and the Startup That Won Its Venture Track',
    seoTitle: 'The First Sikh Hackathon: 13Hacks at UC Berkeley',
    author: 'USM',
    category: 'Hackathons',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/prog-hackathon.jpg',
    excerpt:
      '100+ builders from 9 states, 30 mentors, three days at UC Berkeley — and TruckMind, a transportation startup that walked away with the Venture Track. Here is what happened at the first Sikh hackathon.',
    cta: {
      heading: 'Hear about the next 13Hacks first',
      body: 'Join the list for news about future USM hackathons.',
    },
    markdown: `
In January 2026, United Sikh Movement did something no one had done before: it hosted a hackathon built by and for Sikh students. **13Hacks** ran for three days, January 23–25, at **UC Berkeley**, and brought together **100+ attendees from 9 states** and **30 mentors** from across tech, startups, product, design, and finance.

It was the first Sikh-hosted hackathon in America. It will not be the last.

## What 13Hacks was (and wasn't)

13Hacks was billed as **the Sikh Innovation Sprint**, and that framing mattered. It was open to **all majors, with no coding experience required**. Teams were built around a mix of skills — engineers, designers, business students, future lawyers — because that is what real companies look like.

Over the weekend, participants moved through:

- **Team formation** on day one
- **Hands-on workshops** on the skills they needed to build
- **Late-night hacking**
- **Fireside chats and AMAs** with mentors and community leaders
- **Demos and final pitches** in front of judges

The judges were **Jagjot (JJ) Singh, Dilpreet Sahota, Sargun Kaur, and Navneet Kaur**, and mentors included Sikh leaders across IT, cybersecurity, product, and startups. Organizers **Gursimar Kaur, Puneet Kaur Cheema, and Harsimran Kaur** ran the weekend.

## The startup: TruckMind

The team that won the **Venture Track** was **TruckMind**, a unified transportation platform that brings dispatch, safety, compliance, and back-office automation into one system for carriers.

At 13Hacks, the team showcased TruckMind's **safety compliance module**, focused on do-it-yourself **driver qualification (DQ) file management**. The goal: help trucking carriers move off spreadsheets and reactive workflows toward safety operations that are self-serve and audit-ready — without relying on outside consultants.

In the team's own words after the event, the judges' feedback "reinforced our belief that safety compliance needs to be preventive, operator-friendly, and built for real-world use."

The TruckMind team at 13Hacks: **Gurtej Sahota, Jugraj Singh, Parampreet Singh, Gurvir Virk, and Harpreet Kaur.**

There is something fitting about it. Trucking is an industry where Sikh Americans have a large presence, and one many Sikh families know from the inside. A team of young Sikhs building modern software for it — and getting feedback from Sikh judges and mentors who understood both the tech and the industry — is exactly the kind of thing 13Hacks was designed to make possible.

{{signup}}

## Manshaan AI: a $2,000 prize

![Team Manshaan AI on stage at 13Hacks holding their award plaques and a $2,000 check](/photos/13hacks-manshaan-ai.jpg "Team Manshaan AI with their $2,000 prize at 13Hacks, January 25, 2026.")

On the final day, team **Manshaan AI** took home a **$2,000 prize**, plus award plaques for every member. It was one of several winning teams from a weekend where the bar for pitches was high.

## First place: "be delusional"

Another winning team, **DevRamp**, took first place with a lesson worth repeating. Team member Bhajneek Anand, a data science student at UCSD, wrote afterward that it was his first hackathon, and that one judge's advice stuck: **be delusional** — in your vision, and in what you want to achieve.

His biggest takeaway was not technical:

> If you're not technical, stop forcing yourself to code. Work on the pitch. Focus on the design. Map out the business model. Do what you're actually good at.

His team won, he said, because they fully understood their product's market, competitors, and customers. "Technical execution mattered, but conviction and clarity won the judges over."

If you have never done a hackathon and that sounds like something you could do, we wrote a whole guide: [How to do your first hackathon with no coding experience](/news/first-hackathon-no-coding).

## Why a Sikh hackathon?

Because Sikh students belong at the front of technical innovation, and a community built around them can help them get there.

Hackathons are where a lot of people get their first internship lead, first co-founder, or first taste of building something real. But plenty of students never go, because they assume they are not "technical enough," or they do not know anyone going. 13Hacks removed both barriers: no coding required, and a room full of people who share your values.

In the words of the USM team afterward: 13Hacks was proof of what is possible when we create spaces that are both values-driven and opportunity-rich.

## What's next

Want to hear about the next 13Hacks? Join the list below. And if you are in the Bay Area this fall, the same energy is going professional at [SYNC, the Sikh space at SF Tech Week](/news/sync-sikh-sf-tech-week).
`,
  },

  // ── 4. What is USM (brand) ──
  {
    slug: 'what-is-united-sikh-movement',
    title: 'What Is United Sikh Movement? America’s Largest Sikh Student Network, Explained',
    seoTitle: 'What Is United Sikh Movement (USM)?',
    author: 'USM',
    category: 'Activism & News',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/hero.jpg',
    excerpt:
      'Started by four students in Southern California, USM is now a 40-chapter network helping Sikh youth grow professionally, personally, and spiritually. Here is what we do and how to get involved.',
    cta: {
      heading: 'Stay connected to the movement',
      body: 'One email a month: events near you, new programs, and stories from Sikh students across the country.',
    },
    markdown: `
**United Sikh Movement (USM)** is a national nonprofit that connects and supports Sikh college students across the United States. With **43 SSAs**, it is the **largest Sikh student network in America** — and the second largest in the world.

If you have been to a Sikh Student Association event, a Gurmat camp, a Sikh hackathon, or a Sikh student conference in the last few years, there is a good chance USM was part of it.

## How USM started

It started with four students who wanted more for Sikh student life.

Sikh students across California were carrying the same weight alone: excelling in class while staying true to their identity, searching for mentors who understood their journey, and building careers without compromising their values. Sikh Student Associations existed on many campuses, but each one was an island.

So a handful of students decided the islands should be a network. What began as Southern California chapters gathering for divaans grew, chapter by chapter, into a national network — and then into something bigger.

## What USM does

USM is built on four pillars: **Simran** (spirituality), **Seva** (service), **Sangat** (community), and **Academics**. In practice, that looks like three kinds of programs.

![A session at Camp Kudrat](/photos/prog-camp-kudrat.jpg "Camp Kudrat, USM's annual Sikhi retreat.")

### Sikhi development

- **[Camp Kudrat](/news/camp-kudrat-recap)**, an annual Sikhi retreat in nature — nitnem, kirtan, workshops, and sangat, with phones put away.
- **The Gurmat Sangeet Initiative**, including a 10-week course that became an official UC Davis offering, with **250+ attendees in Fall 2025**.
- **The [Salok Mahala 9 series](/news/salok-mahala-9-meaning)**, where youth facilitators trained with Sikh Dharmsal lead workshops on Guru Tegh Bahadur Ji's teachings.

### Professional development

- **[13Hacks](/news/first-sikh-hackathon-13hacks)**, the first Sikh hackathon in America — 100+ attendees, 9 states, 30 mentors.
- **[Free LSAT mentoring and prep](/news/free-lsat-mentoring)** from Sikhs who scored in the 97th percentile and above, with the Sikh Legal Society.
- **[SYNC](/news/sync-sikh-sf-tech-week)**, the Sikh space at SF Tech Week.

![Participants and mentors at 13Hacks, the first Sikh hackathon, at UC Berkeley](/photos/prog-hackathon.jpg "13Hacks at UC Berkeley: 100+ attendees from 9 states.")

### The SSA network

- **Conferences** that put every chapter in one room — [including the 13th annual conference at USC](/news/west-coast-sikh-conference-2026).
- **Leadership retreats** for SSA board members: 65+ participants from 18 SSAs this year, and 95% said they felt more confident leading their chapter afterward.
- **A national network** of 120+ board members who share playbooks in real time.
- **Advocacy.** After the hate crime at SJSU, USM mobilized West Coast schools toward Sikh awareness trainings with UC and CSU administrators and university police.

![SSA board members at a USM leadership retreat](/photos/prog-leadership-retreat.jpg "SSA board members at a USM leadership retreat.")

{{signup}}

## Who runs USM?

USM is **100% volunteer-led** — regional teams across the West Coast, Midwest, and East Coast, plus student sevadaars on 40 campuses. Most of them were students in an SSA not long ago. Because no one is paid, every donated dollar goes straight to students. USM is a registered 501(c)(3).

## How to get involved

- **If you are a student:** [find the SSA on your campus](/ssas), or come to a USM event. You do not need to be on a board.
- **If your campus has no SSA:** [we will help you start one](/start-an-ssa).
- **If you are a professional:** mentor at 13Hacks, speak at a conference, or come to SYNC.
- **If you want to support Sikh students:** [donate](/donate). It goes directly to programs.

## The short version

USM exists so no Sikh student has to choose between going far and staying rooted. With mentorship from Sikhs who have walked the path and programs built around what students actually need, USM is helping a generation carry their Sikhi into every room they walk into.
`,
  },

  // ── 6. Free LSAT mentoring ──
  {
    slug: 'free-lsat-mentoring',
    title: 'Free LSAT Mentoring From Sikhs Who Scored in the 97th Percentile',
    seoTitle: 'Free LSAT Prep and Mentoring for Sikh Students',
    author: 'USM',
    category: 'Career Development',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/prog-lsat-prep.jpg',
    excerpt:
      'LSAT courses can cost thousands. USM and the Sikh Legal Society offer free LSAT mentoring and prep led by Sikhs who scored in the 97th percentile and above. Here is how it works and how to join.',
    cta: {
      heading: 'Get the next LSAT cohort announcement',
      body: 'New cohorts and mentor sessions are announced to the list first.',
    },
    markdown: `
Law school is expensive before you ever set foot in a classroom. Commercial LSAT courses and private tutors can run into the thousands of dollars, and for a lot of first-generation students, that is the first wall between them and a legal career.

United Sikh Movement offers **free LSAT mentoring and prep**, led by Sikhs who scored in the **97th percentile and above**, in partnership with the **[Sikh Legal Society](https://www.sikhlegalsociety.org/)**.

[Sign up for LSAT prep →](https://forms.gle/NSWRwTXwppjZMbRi6)

## What you get

- **Mentors who have done it.** Your mentors scored in the 97th percentile or higher. They know what the test rewards and where people lose points.
- **It is free.** No course fee, no upsell.
- **People who get where you are coming from.** Mentors are Sikhs who have navigated the same questions you are: how to explain this path to family, how to find your place in a field with few Sikhs, and how to keep your identity front and center while doing it.
- **A path forward.** Through the Sikh Legal Society — a collective of Sikh students and young professionals in law — you can connect with attorneys, peers in law school, and resources for the application process.

## Who it is for

- College students and recent grads **thinking about law school**
- Students who have **started studying** and want structure or accountability
- Anyone who has been **priced out** of commercial prep

You do not need to have decided on law school yet. Plenty of people take the LSAT to find out.

{{signup}}

## How to approach the LSAT (the short version)

Whether or not you join the program, a few principles hold for almost everyone.

1. **Take a diagnostic first.** Take a full, timed practice test before you study anything. Your starting score tells you how much time you need.
2. **Give yourself enough runway.** Most people need a few months of consistent study, not a few weeks of cramming.
3. **Review beats volume.** Understanding why you got a question wrong (and why the right answer is right) matters more than how many questions you do.
4. **Simulate test day.** Do full timed sections in one sitting, under real conditions, well before your test date.
5. **Study with people.** Accountability is the most underrated prep tool. This is a big part of why mentoring works.

Always check the official test format and dates on [LSAC](https://www.lsac.org/), which runs the LSAT; the format has changed in recent years.

## Why USM runs this

USM's academic pillar exists because **chasing excellence is its own kind of seva**. Sikh students should be able to pursue law, medicine, and beyond without leaving their community or their identity at the door — and without paying thousands just to get started.

Next up: **MCAT and DAT prep**, built the same way. Join the list below to hear when they launch.

## Paying for the rest

The LSAT is one cost. If you are looking for help with tuition too, see our guide to [scholarships for Sikh students in the U.S.](/news/sikh-scholarships).
`,
  },

  // ── 7. Dastar at job interviews / workplace rights ──
  {
    slug: 'turban-job-interview',
    title: 'Wearing a Dastar to a Job Interview: Your Rights and Practical Tips',
    seoTitle: 'Wearing a Turban to a Job Interview: Sikh Rights and Tips',
    author: 'USM',
    category: 'Career Development',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/pillar-professional.jpg',
    excerpt:
      'Should you change anything about your dastar, beard, or kara for an interview? What the law says about religious accommodation at work, and practical advice for the interview.',
    cta: {
      heading: 'Career advice from Sikh professionals',
      body: 'Get mentorship opportunities and career events for Sikh students.',
    },
    markdown: `
It is one of the most common questions Sikh students ask as recruiting season starts: **Should I change anything about how I look for a job interview?**

The short answer is no. You do not have to choose between your dastar, your kes, or your kara and a career. This guide covers what the law says, what to do if something comes up, and practical advice for the interview itself.

*This is general information, not legal advice. If you think you have faced discrimination, talk to one of the organizations listed at the end.*

## What the law says

In the United States, **Title VII of the Civil Rights Act of 1964** prohibits employers with 15 or more employees from discriminating based on religion, and requires them to **reasonably accommodate** religious practices — including religious dress and grooming like a turban or unshorn hair — unless doing so would cause "undue hardship."

Two things are worth knowing:

- **The bar for "undue hardship" went up.** In *Groff v. DeJoy* (2023), the Supreme Court unanimously held that employers must show the burden of an accommodation is **substantial in the overall context of their business**, not just a minor cost. ([Supreme Court opinion](https://www.supremecourt.gov/opinions/22pdf/22-174_k536.pdf))
- **Discomfort is not a hardship.** The EEOC's guidance on the workplace rights of Sikhs says that claiming coworkers might be "upset" or "uncomfortable" seeing a turban is **not** undue hardship. ([EEOC guidance](https://www.eeoc.gov/fact-sheet/questions-and-answers-about-workplace-rights-muslims-arabs-south-asians-and-sikhs-under))

Many states add their own protections on top of federal law.

## Before the interview

- **Dress the way you would on your best day at work.** A neatly tied dastar in a color that goes with your outfit reads as polished, the same way a good tie or blazer does.
- **You do not need to disclose or explain your faith.** Your religion is not an interview topic unless you choose to bring it up.
- **If you need an accommodation for the interview itself**, such as a safety-gear question for a lab or site visit, it is fine to ask the recruiter ahead of time. Keep it simple and matter-of-fact.

{{signup}}

## During the interview

- **If someone asks about your dastar out of curiosity**, a short, confident answer works: what it is and what it means to you. Then steer back to why you are a great fit.
- **If a question crosses a line** (for example, whether you would "be willing to remove it"), you can say that it is part of your faith and that you are confident it will not affect your work, then move on. Write down what was asked, by whom, and when.
- **Lead with your work.** The strongest thing you can do is make your skills impossible to ignore.

## After you get the offer

- **Uniforms, PPE, and dress codes:** if a policy conflicts with your articles of faith, ask HR for a religious accommodation in writing. Employers accommodate this all the time, and many already have policies in place.
- **Security screenings and travel:** know your rights before you go. The Sikh Coalition and SALDEF both publish know-your-rights resources.

## A few things to keep in mind

1. **Your identity is a strength in the room.** People remember you. Make sure they remember your work too.
2. **Find the Sikhs already at the company.** Many large employers have Sikh employees or South Asian resource groups. Reach out — most are happy to help.
3. **You are not the first.** Sikhs serve in courtrooms, operating rooms, the military, and C-suites wearing their dastars. The path exists because people walked it.

That is why USM builds spaces like [SYNC](/news/sync-sikh-sf-tech-week) and [13Hacks](/news/first-sikh-hackathon-13hacks): so you meet those professionals before your interview, not after.

## If something goes wrong

If you believe you were discriminated against during hiring or at work, these organizations help Sikhs specifically:

- [The Sikh Coalition](https://www.sikhcoalition.org/)
- [SALDEF](https://saldef.org/)

You can also file a charge with the [EEOC](https://www.eeoc.gov/). There are time limits for filing, so do not wait.
`,
  },

  // ── 8. First hackathon, no coding (broad top-of-funnel) ──
  {
    slug: 'first-hackathon-no-coding',
    title: 'How to Do Your First Hackathon With No Coding Experience',
    seoTitle: 'Your First Hackathon With No Coding Experience',
    author: 'USM',
    category: 'Hackathons',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/prog-hackathon.jpg',
    excerpt:
      "Non-CS major? You can still win. A practical guide to picking a role, finding a team, and pitching — with lessons from 13Hacks, where a first-place team credited the pitch, not the code.",
    cta: {
      heading: 'Want to hear about the next 13Hacks?',
      body: 'Join the list for news about future USM hackathons.',
    },
    markdown: `
Most students who never go to a hackathon skip it for the same reason: *"I'm not technical enough."*

Here is the truth from [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks): **DevRamp**, one of the first-place teams, said conviction and clarity won the judges over — not the code. One of its members wrote afterward:

> If you're not technical, stop forcing yourself to code. Work on the pitch. Focus on the design. Map out the business model. Do what you're actually good at.

This guide walks through how to do exactly that.

## What actually happens at a hackathon

A hackathon is a short, intense event, usually 24 to 72 hours, where small teams build a working prototype of an idea and pitch it to judges. Most follow the same arc:

1. **Kickoff and tracks.** Organizers announce the challenges or "tracks" (for example, a venture track for startup ideas).
2. **Team formation.** If you do not have a team, this is where you find one.
3. **Building.** Workshops, mentor check-ins, and a lot of snacks.
4. **Demos and pitches.** Each team shows what they built and why it matters.

## The roles non-coders own

Every strong hackathon team needs more than engineers. Pick the role that matches your strengths:

- **Product lead.** Defines the problem, talks to "users" (other attendees, mentors), and decides what gets built first.
- **Designer.** Makes the screens, the flow, and the demo look real. Tools like Figma have free plans.
- **Business and market lead.** Who is the customer, who are the competitors, how would this make money?
- **Pitch lead.** Writes and delivers the story. Often the single biggest factor in how judges score.
- **Researcher.** Finds the data, the stats, and the real-world proof that the problem is worth solving.

At 13Hacks, the **Venture Track** winner, TruckMind, won by showing a deep understanding of a real industry problem — trucking safety compliance — and a clear plan to solve it.

{{signup}}

## Before the event

- **Pick one skill to lead with.** You do not need to do everything. Be the best pitch person or the best designer in the room.
- **Learn one no-code tool.** A prototyping tool, a website builder, or a slide deck with clickable screens can make an idea feel real.
- **Come with a problem, not just an idea.** "Small trucking companies manage compliance in spreadsheets" is more useful than "an app for trucks."

## During the event

1. **Find a team early.** Say what you are good at: "I'm not an engineer, but I'll own the pitch and the market research."
2. **Scope small.** One core feature that works beats five that do not.
3. **Talk to mentors.** They are there for you. Ask them to poke holes in your idea on day one, not the last hour.
4. **Start the pitch halfway through**, not at the end. It will shape what gets built.
5. **Sleep a little.** Seriously.

## The pitch

Judges usually have a few minutes per team. A simple structure works:

1. **The problem**, in one sentence, with a real example.
2. **Who has it**, and how big the group is.
3. **Your solution**, shown in a live or clickable demo.
4. **Why you** — what your team understands that others do not.
5. **What's next** if you kept building.

Know your market, your competitors, and your customer cold. That is what DevRamp said made the difference at 13Hacks.

Here is what a strong problem slide looks like. This one, from a 13Hacks pitch, makes the case in four numbers before the product even appears:

![A problem slide from a 13Hacks pitch titled "The $461 Billion Crisis," showing a 227K+ patient backlog, a 16–30 month wait for diagnosis, 90% of patients exceeding guidelines, and a $461B annual cost](/photos/13hacks-pitch-slide.jpg "A problem slide from a 13Hacks pitch: the problem, sized in numbers.")

## Why your first hackathon should be one where you belong

The hardest part of a first hackathon is walking into a room where you do not know anyone. That is why 13Hacks was **open to all majors with no coding experience required**, and why mentors were there from start to finish. Students formed teams, learned new skills, and pitched real projects alongside people who share their values.

Want to hear about the next 13Hacks? Join the list below.
`,
  },

  // ── 9. Salok Mahala 9 ──
  {
    slug: 'salok-mahala-9-meaning',
    title: "Salok Mahala 9: What Guru Tegh Bahadur Ji's Saloks Say to You in Your 20s",
    seoTitle: 'Salok Mahala 9 Meaning: Guru Tegh Bahadur Ji\'s Teachings',
    author: 'USM',
    category: 'Sikhi',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/prog-salok-mahala-9.jpg',
    excerpt:
      "The saloks of Guru Tegh Bahadur Ji near the end of Guru Granth Sahib Ji speak directly to fear, attachment, and courage. An introduction for young Sikhs, and how USM's youth-led series teaches them.",
    cta: {
      heading: 'Join the next Salok Mahala 9 cohort',
      body: 'Workshops led by trained youth facilitators. Join the list to hear when the next series opens.',
    },
    markdown: `
Near the very end of Sri Guru Granth Sahib Ji are the **Saloks of the Ninth Guru, Guru Tegh Bahadur Ji** — commonly called **Salok Mahala 9**. Many Sikhs know them from the Bhog of a Sehaj or Akhand Paath, when they are read just before Mundavani.

They are short. They are also some of the most direct words in Gurbani about the things people in their late teens and twenties wrestle with most: **fear, attachment, what lasts, and where to find strength.**

This is an introduction, not a translation or a replacement for sitting with the Bani yourself, or learning from people who have studied it deeply.

## Who was Guru Tegh Bahadur Ji?

Guru Tegh Bahadur Ji was the ninth Sikh Guru. He is remembered as **Hind di Chadar**, the shield of India, for giving his life in **Delhi in 1675** to defend the freedom of others to practice their faith — people whose religion was not his own. Gurdwara Sis Ganj Sahib in Chandni Chowk marks the place of his shaheedi. The Sikh world marked the **350th anniversary** of his martyrdom in 2025.

His Bani appears in Guru Granth Sahib Ji across several raags, and his saloks are gathered near the end of the Guru Granth Sahib.

## The themes of Salok Mahala 9

### Everything you are attached to is temporary

Again and again, the saloks point out that the body, wealth, status, and even relationships do not last forever — and that clinging to them as if they will is the root of a lot of suffering. That is not a call to stop caring. It is an invitation to hold things with open hands, and to anchor yourself in what does not change: Naam.

### Fearlessness, both ways

One of the most quoted lines of the saloks describes the person of wisdom as one who **"frightens no one, and is afraid of no one"** (*bhai kahoo ko det neh, neh bhai maanat aan*).

Think about how much of college life runs on fear: fear of failing, of falling behind, of what people think, of the future. And think about how often fear makes people hurt others. The Guru's words describe a freedom from both. Given how Guru Tegh Bahadur Ji lived and gave his life, it is not an abstract idea.

{{signup}}

### Remember while there is time

The saloks carry an urgency: life passes quickly, so do not wait for "later" to remember Vaheguru. For students who keep telling themselves they will get serious about Sikhi after exams, after graduation, after the job, it is a direct message.

### Strength comes from the Guru

Some of the final saloks speak of feeling that one's strength is gone and seeking refuge — and of strength returning through the Guru's support. Many people find comfort in these lines during the hardest seasons of their lives.

## Why learn it from people your age?

USM's **Salok Mahala 9 Series** was built on a simple idea: the person teaching you should be someone who gets where you are.

Working with **Sikh Dharmsal**, USM trained **6 youth facilitators** to lead workshops on Guru Tegh Bahadur Ji's Salok Mahala 9. The sessions are built for students, with time to ask questions and talk about how these teachings apply to everyday life. The series is expanding to SSAs across the West Coast.

If you want to go deeper into Gurbani more broadly, start with USM's [Sikhi 101 guide](/guides/sikhi-101), or come to [Camp Kudrat](/news/camp-kudrat-recap), USM's annual Sikhi retreat.

![Kirtan with traditional string instruments and tabla at a USM Gurmat Sangeet program](/photos/prog-gurmat-sangeet.jpg "USM's Gurmat Sangeet course, now an official UC Davis offering.")

## How to start reading Salok Mahala 9

1. **Read a few saloks at a time**, not all at once. Pick one line to carry with you for the day.
2. **Use a reliable translation**, and when you can, learn the meaning of the original words. A lot of depth is lost in English.
3. **Listen to it in kirtan or katha.** Hearing Bani sung or explained brings it alive in a different way.
4. **Talk about it with someone.** That is what sangat is for, and what the Salok Mahala 9 Series is designed to give you.
`,
  },

  // ── 10. Being Sikh in college ──
  {
    slug: 'sikh-in-college',
    title: 'Being Sikh in College: Finding Sangat, Handling Questions, and Staying Grounded',
    seoTitle: 'Being Sikh in College: Finding Community and Sangat',
    author: 'USM',
    category: 'Student Life',
    publishedAt: PUBLISHED,
    coverImageUrl: '/photos/pillar-sikhi.jpg',
    excerpt:
      "For a lot of Sikh students, college is the first time Sikhi becomes a choice instead of a routine. A practical guide to finding community, answering questions about your identity, and not doing it alone.",
    cta: {
      heading: 'You are not doing this alone',
      body: 'Join the student list for events near your campus, retreats, and stories from Sikh students across the country.',
    },
    markdown: `
For a lot of Sikh students, college is the first time Sikhi becomes a **choice** instead of a routine. There is no one waking you up for nitnem, no weekly trip to the gurdwara with family, and a lot of new people who have never met a Sikh before.

That can feel isolating. It can also be the moment your Sikhi becomes truly your own. This guide is for the first-year student, the transfer, and anyone who has felt a little disconnected since starting school.

## Find your sangat in the first month

The single biggest thing you can do is find other Sikhs early, before the semester gets busy.

- **Look for your campus SSA.** Most larger campuses have a Sikh Student Association. [Find the SSA on your campus](/ssas) on USM's map of 43 SSAs.
- **No SSA? Start one.** It takes fewer people than you think. [USM will help you start an SSA](/start-an-ssa), with a coordinator and playbooks from chapters that have done it.
- **Find the nearest gurdwara.** Even going once a month for langar and sangat makes a difference.
- **Go to one bigger event.** Conferences and retreats connect you with Sikhs from other campuses. The [13th annual USM conference is at USC, November 6–8](/news/west-coast-sikh-conference-2026).

## Answering questions about your identity

You will get questions — about your dastar, your kara, your name, why you do not cut your hair. Most come from curiosity, not hostility.

- **Have a one-sentence answer ready.** "It's part of my faith. Sikhs keep our hair uncut as a gift from God, and the turban keeps it covered and reminds me of who I want to be." Short, confident, and yours.
- **You do not owe anyone a lecture.** Answer as much as you want to.
- **Use it as a bridge.** Some of the best friendships start with "What does that mean?"

If a question crosses into harassment, you do not have to handle it alone. Talk to your SSA, your university's bias-reporting office, or organizations like the Sikh Coalition. When a hate crime happened at SJSU, USM mobilized West Coast schools toward Sikh awareness trainings with UC and CSU administrators and university police, so chapters were not left to handle it alone.

{{signup}}

## Keeping your Sikhi when your schedule is chaos

- **Keep it small and daily.** Even one bani you do consistently beats an ambitious routine you drop by week three.
- **Attach it to something you already do**, like Japji Sahib on the walk to your first class, or Kirtan Sohila before sleep.
- **Find a study-and-simran buddy.** Accountability works for Sikhi the same way it works for the gym.
- **Go deeper once a year.** A retreat like [Camp Kudrat](/news/camp-kudrat-recap) can reset everything. One camper told us that after camp they started doing Kirtan Sohila before sleeping and were able to let go of their anxiety medication.

![A session at Camp Kudrat](/photos/prog-camp-kudrat.jpg "Camp Kudrat: phones away, sangat in.")

## When Sikhi feels far away

Plenty of students go through a stretch where they feel disconnected, questioning, or guilty for drifting. That is more common than anyone admits.

- **You are not alone in it.** Talk to someone a year or two ahead of you who has been through it.
- **Start with learning, not pressure.** USM's [Sikhi 101 guide](/guides/sikhi-101) and the youth-led [Salok Mahala 9 series](/news/salok-mahala-9-meaning) are good places to begin.
- **Stay close to sangat** even when you are not sure where you stand. Coming back is always easier when the door stayed open.

At USM we have seen students start tying a dastar, start keeping kes, and take Amrit — often after a season of feeling far away.

## Building your future without leaving your identity behind

College is also where careers start. You should not have to choose between ambition and identity:

- Build something at [13Hacks, the first Sikh hackathon](/news/first-sikh-hackathon-13hacks) (no coding required).
- Get [free LSAT mentoring](/news/free-lsat-mentoring) if law is on your mind.
- Read what Sikh professionals say about [wearing a dastar to a job interview](/news/turban-job-interview).
- Look for [scholarships built for Sikh students](/news/sikh-scholarships).

## The bottom line

You do not have to figure out being Sikh in college by yourself. There are 43 SSAs and more than 120 SSA board members across the country who have been exactly where you are. Find them early.
`,
  },
];
