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

module.exports = { isExternallyAssessed, CATALOG, CISCO_PROGRAMMES, FIELD_ICT, ensureCiscoProgrammes };
