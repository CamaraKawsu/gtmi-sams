/**
 * Public-catalogue content for each programme code. This is presentation copy
 * only (nothing here affects grading, fees or admissions), so it lives in code
 * rather than the database. Unknown codes still list fine, with plain defaults.
 *
 * Tracks:
 *   ICT    GTMI's own three-level ICT pathway: CTE (1) -> CIT (2) -> DIT (3)
 *   CISCO  Cisco Networking Academy courses delivered at GTMI
 */
const CATALOG = {
  CTE: {
    track: 'ICT', level: 1, levelLabel: 'Level 1',
    tagline: 'The starting point: confident, everyday digital skills.',
    outcomes: [
      'Use a computer and Windows with confidence',
      'Produce documents, spreadsheets and presentations',
      'Work safely and professionally in a digital workplace',
    ],
    next: 'CIT',
  },
  CIT: {
    track: 'ICT', level: 2, levelLabel: 'Level 2',
    tagline: 'Build on the basics with intermediate office and networking skills.',
    outcomes: [
      'Understand computer systems and networks',
      'Handle larger documents, databases and spreadsheets',
      'Serve customers well and present with confidence',
    ],
    next: 'DIT',
  },
  VED: {
    track: 'ICT', level: null, levelLabel: 'Creative skills',
    tagline: 'Learn to shoot, edit and finish video and photos for social media, business and broadcast.',
    outcomes: [
      'Plan, edit and export a complete video project',
      'Take and retouch professional photographs',
      'Build a portfolio of finished work',
    ],
    next: null,
  },
  GRD: {
    track: 'ICT', level: null, levelLabel: 'Creative skills',
    tagline: 'Design logos, posters, social media graphics and print material.',
    outcomes: [
      'Apply the principles of design, colour and typography',
      'Edit images and create logos and layouts',
      'Build a portfolio of finished design work',
    ],
    next: null,
  },
  MMD: {
    track: 'ICT', level: null, levelLabel: 'Diploma',
    tagline: 'Graphic design and video editing in one diploma: from logos and branding to promo videos.',
    outcomes: [
      'Design logos, brand identities, flyers and social media campaigns',
      'Edit and finish promotional videos with titles, colour and audio',
      'Combine design and video into a complete client project and portfolio',
    ],
    next: null,
  },
  CYS: {
    track: 'ICT', level: null, levelLabel: 'Technical skills',
    tagline: 'Learn to defend networks, systems and web applications.',
    outcomes: [
      'Understand threats, risks and how attacks work',
      'Secure networks, systems and web applications',
      'Respond to incidents and test security ethically',
    ],
    next: null,
  },
  FSW: {
    track: 'ICT', level: null, levelLabel: 'Technical skills',
    tagline: 'Build complete web applications, from the page a visitor sees to the database behind it.',
    outcomes: [
      'Build responsive websites with HTML, CSS and JavaScript',
      'Create web servers and APIs with Node.js and Express',
      'Deliver a full web application as a portfolio project',
    ],
    next: null,
  },
  CHM: {
    track: 'ICT', level: null, levelLabel: 'Technical skills',
    tagline: 'Learn to assemble, upgrade, diagnose and repair computers and set up small office equipment.',
    outcomes: [
      'Identify, assemble and upgrade computer hardware',
      'Install operating systems and diagnose common faults',
      'Maintain computers, printers and small office networks',
    ],
    next: null,
  },
  DIT: {
    track: 'ICT', level: 3, levelLabel: 'Level 3',
    tagline: 'Advanced skills, including building websites.',
    outcomes: [
      'Advanced Excel, Access and Word for the workplace',
      'Build web pages with HTML, CSS and JavaScript',
      'Understand networks at an advanced level',
    ],
    next: null,
  },
  ITE: {
    track: 'CISCO', level: 1, levelLabel: 'Cisco Networking Academy',
    tagline: 'Hardware, operating systems and troubleshooting: the route into IT support.',
    // Cisco's own structure: one course made up of 14 modules (chapters in the v7 book).
    curriculum: [{
      title: 'IT Essentials',
      modules: 14,
      topics: [
        'Introduction to Personal Computer Hardware', 'PC Assembly', 'Advanced Computer Hardware',
        'Preventive Maintenance and Troubleshooting', 'Networking Concepts', 'Applied Networking',
        'Laptops and Other Mobile Devices', 'Printers', 'Virtualization and Cloud Computing',
        'Windows Installation', 'Windows Configuration', 'Mobile, Linux, and macOS Operating Systems',
        'Security', 'The IT Professional',
      ],
    }],
    outcomes: [
      'Assemble and maintain a PC',
      'Install and configure operating systems',
      'Diagnose and fix common faults',
    ],
  },
  CCNA: {
    track: 'CISCO', level: 2, levelLabel: 'Cisco Networking Academy',
    tagline: 'Routing, switching and network security, aligned to the Cisco CCNA.',
    // Cisco's CCNA v7 is three courses (older versions called them CCNA 1, 2, 3 or "semesters").
    curriculum: [
      { title: 'CCNA 1: Introduction to Networks (ITN)', modules: 17, topics: ['Networking Today', 'Basic Switch and End Device Configuration', 'Protocols and Models', 'Physical Layer', 'Number Systems', 'Data Link Layer', 'Ethernet Switching', 'Network Layer', 'Address Resolution', 'Basic Router Configuration', 'IPv4 Addressing', 'IPv6 Addressing', 'ICMP', 'Transport Layer', 'Application Layer', 'Network Security Fundamentals', 'Build a Small Network'] },
      { title: 'CCNA 2: Switching, Routing and Wireless Essentials (SRWE)', modules: 16, topics: ['Basic Device Configuration', 'Switching Concepts', 'VLANs', 'Inter-VLAN Routing', 'STP', 'EtherChannel', 'DHCPv4', 'SLAAC and DHCPv6', 'FHRP Concepts', 'LAN Security Concepts', 'Switch Security Configuration', 'WLAN Concepts', 'WLAN Configuration', 'Routing Concepts', 'IP Static Routing', 'Troubleshoot Static and Default Routes'] },
      { title: 'CCNA 3: Enterprise Networking, Security and Automation (ENSA)', modules: 14, topics: ['Single-Area OSPFv2', 'Network Security Concepts', 'ACL Concepts', 'ACLs for IPv4', 'NAT for IPv4', 'WAN Concepts', 'VPN and IPsec Concepts', 'QoS Concepts', 'Network Management', 'Network Design', 'Network Troubleshooting', 'Network Virtualization', 'Network Automation'] },
    ],
    outcomes: [
      'Configure and troubleshoot switches and routers',
      'Plan IP addressing and wireless networks',
      'Understand network security and automation',
    ],
  },
};

/** Programmes added by `npm run add:cisco` (and the seed).
 *  SAMS records one course per Cisco *course* (that is the unit with its own
 *  register, marks and instructor). The modules inside each course are shown
 *  on the public page from CATALOG[...].curriculum.
 *  Duration and fee are GTMI's: IT Essentials 4 months, 10,000 GMD; CCNA 6 months, 15,000 GMD. */
const CISCO_PROGRAMMES = [
  { code: 'ITE', name: 'Cisco IT Essentials', level: 1, durationMonths: 4, fee: 10000,
    courses: ['IT Essentials'] },
  { code: 'CCNA', name: 'Cisco CCNA Networking', level: 2, durationMonths: 6, fee: 15000,
    courses: [
      'CCNA 1: Introduction to Networks (ITN)',
      'CCNA 2: Switching, Routing and Wireless Essentials (SRWE)',
      'CCNA 3: Enterprise Networking, Security and Automation (ENSA)',
    ] },
];

/** Cisco Networking Academy programmes are assessed and certified by Cisco:
 *  marks and exams stay in Cisco's system, so SAMS does not take marks for them. */
const isExternallyAssessed = (programmeCode) => CATALOG[programmeCode]?.track === 'CISCO';

const FIELD_ICT = 'Information and Communications Technology (ICT)';
const FIELD_CISCO = 'Cisco Networking Academy (ICT)';

/** Create the Cisco programmes, their courses, fee and an open (FORMING) class.
 *  Safe to run more than once. The duration is only filled in when empty; the fee is
 *  kept at GTMI's official amount (a new fee row is added if it differs). */
async function ensureCiscoProgrammes(prisma, year = new Date().getFullYear()) {
  const made = [];
  for (const def of CISCO_PROGRAMMES) {
    let programme = await prisma.programme.findFirst({ where: { code: def.code } });
    if (!programme) {
      programme = await prisma.programme.create({
        data: { code: def.code, name: def.name, fieldOfEducation: FIELD_CISCO, durationMonths: def.durationMonths },
      });
      made.push(def.code);
    } else if (!programme.durationMonths) {
      await prisma.programme.update({ where: { id: programme.id }, data: { durationMonths: def.durationMonths } });
    }
    // GTMI's official Cisco fees (ITE 10,000, CCNA 15,000). If the latest fee differs, add a new
    // fee row from today; earlier rows are kept so past payments still refer to the right fee.
    const latest = await prisma.feeStructure.findFirst({ where: { programmeId: programme.id }, orderBy: { effectiveFrom: 'desc' } });
    if (!latest || Number(latest.amount) !== def.fee) {
      await prisma.feeStructure.create({ data: { programmeId: programme.id, amount: def.fee, currency: 'GMD', effectiveFrom: latest ? new Date() : new Date(`${year}-01-01`) } });
    }
    // Earlier versions created topic-style rows (ITE-M1 ...). Remove them if unused.
    const old = await prisma.course.findMany({ where: { programmeId: programme.id, code: { startsWith: `${def.code}-M` } }, include: { _count: { select: { offerings: true } } } });
    for (const c of old) if (!c._count.offerings) await prisma.course.delete({ where: { id: c.id } });
    for (let i = 0; i < def.courses.length; i++) {
      const code = `${def.code}-${i + 1}`;
      if (!(await prisma.course.findFirst({ where: { code } }))) {
        await prisma.course.create({ data: { code, title: def.courses[i], creditHours: 2, level: def.level, programmeId: programme.id } });
      }
    }
    const open = await prisma.cohort.findFirst({ where: { programmeId: programme.id, status: 'FORMING', deletedAt: null } });
    if (!open) {
      const n = await prisma.cohort.count({ where: { programmeId: programme.id, code: { startsWith: `${def.code}-${year}-` } } });
      await prisma.cohort.create({ data: { code: `${def.code}-${year}-${String(n + 1).padStart(2, '0')}`, programmeId: programme.id, status: 'FORMING', minStudents: 20 } });
    }
  }
  return made;
}

/** GTMI's own ICT pathway. Names, durations, fees and modules come from the official
 *  CTE / CIT / DIT transcripts and the Registrar. Fees are only set when a programme
 *  has no fee yet, so an amount an Admin has edited is never overwritten. */
const GTMI_PROGRAMMES = [
  { code: 'CTE', name: 'Computing and Technology Essentials', level: 1, durationMonths: 3, fee: 3500,
    modules: [
      'Computer Basics & Digital Foundations',
      'Operating System Fundamentals (Microsoft Windows)',
      'Word Processing Fundamentals — Microsoft Word',
      'Spreadsheet Fundamentals — Microsoft Excel',
      'Presentation Fundamentals — Microsoft PowerPoint',
      'Database Fundamentals — Microsoft Access',
      'Digital Workplace & Employability Skills',
    ] },
  { code: 'CIT', name: 'Certificate in Information Technology', level: 2, durationMonths: 3, fee: 5500,
    modules: [
      'Computer Systems and Networks (Intermediate)',
      'Word Processing Application — Microsoft Word (Intermediate)',
      'Database Application — Microsoft Access (Intermediate)',
      'Customer Care (Beginner to Intermediate)',
      'Spreadsheet Applications — Microsoft Excel (Intermediate)',
      'Presentation Application — Microsoft PowerPoint (Intermediate to Advanced)',
    ] },
  { code: 'DIT', name: 'Diploma in Information Technology', level: 3, durationMonths: 6, fee: 9500,
    modules: [
      'Computer Systems and Networks (Advanced)',
      'Advanced Spreadsheet Applications — Microsoft Excel',
      'Advanced Database Applications — Microsoft Access',
      'Advanced Word Processing Applications — Microsoft Word',
      'Web Development with HTML, CSS, and JavaScript',
    ] },
  // Added by GTMI (Nov 2026): 4 months, 6,000 GMD, orientation required, no uniform.
  { code: 'VED', name: 'Video Editing & Photography', level: 1, durationMonths: 4, fee: 6000, renameFrom: 'Video Editing',
    modules: [
      'Introduction to Video Production',
      'Editing Fundamentals',
      'Audio Editing and Sound Design',
      'Titles, Graphics and Colour',
      'Social Media and Mobile Editing',
      'Final Project and Portfolio',
      'Photography Fundamentals',
      'Photo Editing and Retouching',
    ] },
  // Added by GTMI (Nov 2026). The module lists are a first draft for the instructors to confirm.
  { code: 'GRD', name: 'Graphic Design', level: 1, durationMonths: 4, fee: 6000,
    modules: [
      'Principles of Design, Colour and Composition',
      'Image Editing and Manipulation',
      'Vector Graphics and Logo Design',
      'Typography and Layout',
      'Branding, Print and Social Media Design',
      'Final Project and Portfolio',
    ] },
  // Diploma in Multimedia Design: GTMI's own curriculum (lecturer Mr. Sowe). One module per month.
  // Software: Adobe Illustrator, Photoshop and Premiere Pro.
  { code: 'MMD', name: 'Diploma in Multimedia Design', level: 1, durationMonths: 6, fee: 10000, renameFrom: 'Multimedia',
    modules: [
      'Graphic Design Fundamentals',
      'Branding and Advanced Design',
      'Advanced Graphic and Digital Design',
      'Video Editing Fundamentals',
      'Advanced Video Editing',
      'Multimedia Integration and Final Project',
    ],
    // First-release draft titles, replaced only where nobody has edited them.
    legacyModules: [
      'Introduction to Multimedia and Digital Media', 'Graphic Design Essentials', 'Video Production and Editing',
      'Audio Production and Sound Design', '2D Animation and Motion Graphics', 'Web and Interactive Media Basics',
      'Photography and Visual Storytelling', 'Final Project and Portfolio',
    ] },
  // Added Dec 2026 from the 2026 brochure (6 months 15,000 GMD; 3 months 10,000 GMD).
  // Module lists are first drafts for the instructors to confirm.
  { code: 'FSW', name: 'Full-Stack Web Development', level: 1, durationMonths: 6, fee: 15000,
    modules: [
      'Web Foundations: HTML and CSS',
      'JavaScript Programming',
      'Responsive Design and Front-End Frameworks',
      'Server-Side Development with Node.js and Express',
      'Databases and APIs',
      'Final Project and Deployment',
    ] },
  { code: 'CHM', name: 'Computer Hardware and Maintenance', level: 1, durationMonths: 3, fee: 10000,
    modules: [
      'Computer Components and Assembly',
      'Operating System Installation and Configuration',
      'Troubleshooting, Repair and Preventive Maintenance',
      'Peripherals, Printers and Small Office Networks',
    ] },
  // Draft module list for the instructors to confirm.
  { code: 'CYS', name: 'Cyber Security', level: 1, durationMonths: 6, fee: 15000,
    modules: [
      'Introduction to Cyber Security and Risk',
      'Networking Fundamentals for Security',
      'Operating Systems and Endpoint Security',
      'Cryptography and Secure Communication',
      'Network Defence: Firewalls, VPNs and Monitoring',
      'Ethical Hacking and Penetration Testing Basics',
      'Web Application Security',
      'Incident Response, Forensics Basics and Capstone Project',
    ] },
];

/** The official GTMI award scale: Assessment 60 + Exam 40, pass mark 80, .5 rounds up. */
async function ensureGtmiGradingScheme(prisma) {
  const existing = await prisma.gradingScheme.findFirst({ where: { name: 'GTMI Standard Award Scale' } });
  if (existing) return existing;
  return prisma.gradingScheme.create({
    data: {
      name: 'GTMI Standard Award Scale', version: 1, effectiveFrom: new Date('2020-01-01'),
      roundBeforeGrade: true, decimalPlaces: 0, passMark: 80,
      bands: { create: [
        { minScore: 96, maxScore: 100, letter: 'A+', gradePoint: 4, isPass: true },
        { minScore: 90, maxScore: 95, letter: 'B+', gradePoint: 3, isPass: true },
        { minScore: 80, maxScore: 89, letter: 'B', gradePoint: 2, isPass: true },
        { minScore: 0, maxScore: 79, letter: 'F', gradePoint: 0, isPass: false },
      ] },
    },
  });
}

/** Create CTE, CIT and DIT with their modules, fee and an open (FORMING) class, plus the
 *  grading scheme. Safe to run more than once; nothing existing is changed or removed. */
async function ensureGtmiProgrammes(prisma, year = new Date().getFullYear()) {
  const made = [];
  await ensureGtmiGradingScheme(prisma);
  for (const def of GTMI_PROGRAMMES) {
    let programme = await prisma.programme.findFirst({ where: { code: def.code } });
    if (!programme) {
      programme = await prisma.programme.create({
        data: { code: def.code, name: def.name, fieldOfEducation: FIELD_ICT, durationMonths: def.durationMonths },
      });
      made.push(def.code);
    } else if (def.renameFrom && programme.name === def.renameFrom && prisma.programme.update) {
      // An earlier release used a shorter name; only that exact old name is replaced.
      programme = await prisma.programme.update({ where: { id: programme.id }, data: { name: def.name } });
    }
    const anyFee = await prisma.feeStructure.findFirst({ where: { programmeId: programme.id } });
    if (!anyFee) {
      await prisma.feeStructure.create({ data: { programmeId: programme.id, amount: def.fee, currency: 'GMD', effectiveFrom: new Date(`${year}-01-01`) } });
    }
    for (let i = 0; i < def.modules.length; i++) {
      const code = `${def.code}-M${i + 1}`;
      const have = await prisma.course.findFirst({ where: { code } });
      if (!have) {
        await prisma.course.create({ data: { code, title: def.modules[i], creditHours: 2, level: def.level, programmeId: programme.id } });
      } else if (def.legacyModules && have.title === def.legacyModules[i] && have.title !== def.modules[i] && prisma.course.update) {
        await prisma.course.update({ where: { id: have.id }, data: { title: def.modules[i] } });
      }
    }
    // Draft modules beyond the official list are retired, but only if untouched and never taught.
    for (let i = def.modules.length; def.legacyModules && i < def.legacyModules.length; i++) {
      const extra = await prisma.course.findFirst({ where: { code: `${def.code}-M${i + 1}`, title: def.legacyModules[i], deletedAt: null } });
      if (extra && prisma.course.update && prisma.courseOffering && (await prisma.courseOffering.count({ where: { courseId: extra.id } })) === 0) {
        await prisma.course.update({ where: { id: extra.id }, data: { deletedAt: new Date() } });
      }
    }
    const open = await prisma.cohort.findFirst({ where: { programmeId: programme.id, status: 'FORMING', deletedAt: null } });
    if (!open) {
      const n = await prisma.cohort.count({ where: { programmeId: programme.id, code: { startsWith: `${def.code}-${year}-` } } });
      await prisma.cohort.create({ data: { code: `${def.code}-${year}-${String(n + 1).padStart(2, '0')}`, programmeId: programme.id, status: 'FORMING', minStudents: 20 } });
    }
  }
  return made;
}

module.exports = { isExternallyAssessed, CATALOG, CISCO_PROGRAMMES, GTMI_PROGRAMMES, FIELD_ICT, ensureCiscoProgrammes, ensureGtmiProgrammes };
