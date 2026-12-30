// 100% synthetic company, employees and review questions. Northvale Works is fictional.
export const COMPANY = "Northvale Works";
export const DEMO_TODAY_ISO = "2027-01-03";
export const FIXED_EMPLOYEE_ID = "jordan-pike";

export const DEPARTMENTS = [
  {
    "id": "operations",
    "name": "Operations",
    "headcount": 18,
    "manager": "Dana Whitfield",
    "surveyGroup": "Operations"
  },
  {
    "id": "customer-care",
    "name": "Customer Care",
    "headcount": 14,
    "manager": "Marcus Ellery",
    "surveyGroup": "Customer Care"
  },
  {
    "id": "finance",
    "name": "Finance",
    "headcount": 9,
    "manager": "Priya Raman",
    "surveyGroup": "Finance"
  },
  {
    "id": "technology",
    "name": "Technology",
    "headcount": 8,
    "manager": "Owen Castellano",
    "surveyGroup": "Technology"
  },
  {
    "id": "marketing",
    "name": "Marketing",
    "headcount": 4,
    "manager": "Lena Okafor",
    "surveyGroup": "Marketing & Administration"
  },
  {
    "id": "administration",
    "name": "Administration",
    "headcount": 3,
    "manager": "Lena Okafor",
    "surveyGroup": "Marketing & Administration"
  }
];

export const EMPLOYEES = [
  {
    "id": "jordan-pike",
    "name": "Jordan Pike",
    "firstName": "Jordan",
    "department": "operations"
  },
  {
    "id": "samira-holt",
    "name": "Samira Holt",
    "firstName": "Samira",
    "department": "operations"
  },
  {
    "id": "chris-bell",
    "name": "Chris Bell",
    "firstName": "Chris",
    "department": "operations"
  },
  {
    "id": "avery-quinn",
    "name": "Avery Quinn",
    "firstName": "Avery",
    "department": "customer-care"
  },
  {
    "id": "noor-haddad",
    "name": "Noor Haddad",
    "firstName": "Noor",
    "department": "customer-care"
  },
  {
    "id": "theo-marsh",
    "name": "Theo Marsh",
    "firstName": "Theo",
    "department": "customer-care"
  },
  {
    "id": "riley-santos",
    "name": "Riley Santos",
    "firstName": "Riley",
    "department": "finance"
  },
  {
    "id": "morgan-achebe",
    "name": "Morgan Achebe",
    "firstName": "Morgan",
    "department": "finance"
  },
  {
    "id": "casey-lindqvist",
    "name": "Casey Lindqvist",
    "firstName": "Casey",
    "department": "finance"
  },
  {
    "id": "jamie-osei",
    "name": "Jamie Osei",
    "firstName": "Jamie",
    "department": "technology"
  },
  {
    "id": "robin-falk",
    "name": "Robin Falk",
    "firstName": "Robin",
    "department": "technology"
  },
  {
    "id": "harper-dunn",
    "name": "Harper Dunn",
    "firstName": "Harper",
    "department": "technology"
  },
  {
    "id": "elliot-vance",
    "name": "Elliot Vance",
    "firstName": "Elliot",
    "department": "marketing"
  },
  {
    "id": "sasha-romero",
    "name": "Sasha Romero",
    "firstName": "Sasha",
    "department": "marketing"
  },
  {
    "id": "drew-nakamura",
    "name": "Drew Nakamura",
    "firstName": "Drew",
    "department": "marketing"
  },
  {
    "id": "peyton-alvarez",
    "name": "Peyton Alvarez",
    "firstName": "Peyton",
    "department": "administration"
  },
  {
    "id": "quinn-mercer",
    "name": "Quinn Mercer",
    "firstName": "Quinn",
    "department": "administration"
  },
  {
    "id": "rowan-ellis",
    "name": "Rowan Ellis",
    "firstName": "Rowan",
    "department": "administration"
  }
];

export const CORE_VALUES = [
  {
    "name": "Own the Outcome",
    "description": "We take responsibility for results, follow through, and speak up early when something is off track."
  },
  {
    "name": "Make It Clear",
    "description": "We share information openly and plainly, so everyone knows what is expected and why."
  },
  {
    "name": "Better Together",
    "description": "We help each other succeed, treat people with respect, and put the team ahead of individual credit."
  }
];

export const ROSTER = (() => {
  const list = EMPLOYEES.map((e) => ({ ...e }));
  for (const d of DEPARTMENTS) {
    const count = list.filter((e) => e.department === d.id).length;
    for (let i = count + 1; i <= d.headcount; i++) {
      list.push({
        id: "synthetic-" + d.id + "-" + i,
        name: d.name + " team member " + String(i).padStart(2, "0"),
        firstName: d.name + " team member " + String(i).padStart(2, "0"),
        department: d.id,
        additional: true,
      });
    }
  }
  return list;
})();export const employeeById = (id) => ROSTER.find((e) => e.id === id);
export const departmentById = (id) => DEPARTMENTS.find((d) => d.id === id);

export function formatDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return months[m - 1] + " " + d + ", " + y;
}

export const CYCLES = {
  quarterly: { id: "quarterly", name: "Quarterly", label: "Q4 2026 (Oct–Dec)", tile: "Quarterly · Q4 2026", horizon: "Next quarter (Jan–Mar 2027)", suggestedDate: "2027-03-31" },
  semiannual: { id: "semiannual", name: "Semi-annual", label: "Second half 2026 (Jul–Dec)", tile: "Semi-annual · 2026", horizon: "First half 2027 (Jan–Jun 2027)", suggestedDate: "2027-06-30" },
  annual: { id: "annual", name: "Annual", label: "2026 annual review", tile: "Annual · 2026", horizon: "Full year 2027", suggestedDate: "2027-12-31" },
};
