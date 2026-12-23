"""Stand-in for cms_db while it is not connected (CMS_DB_URL empty).
Same shape as the SELECTs in cms_repository.py return."""

PUBLISHERS = [
    {"id": 1, "code": "ATI", "name": "ATI", "contact": "Rachel Moore", "email": "rachel.moore@ati.example"},
    {"id": 2, "code": "HK", "name": "Human Kinetics", "contact": "Mark Davis", "email": "mdavis@hk.example"},
    {"id": 3, "code": "HSP", "name": "HSP", "contact": "Laura Chen", "email": "lchen@hsp.example"},
    {"id": 4, "code": "JBL", "name": "Jones & Bartlett (JBL)", "contact": "Kevin Price", "email": "kprice@jbl.example"},
    {"id": 5, "code": "ART", "name": "Artech House", "contact": "Sophie Grant", "email": "sgrant@artech.example"},
    {"id": 6, "code": "LWW", "name": "LWW", "contact": "Daniel Ross", "email": "dross@lww.example"},
    {"id": 7, "code": "ARC", "name": "Archetype", "contact": "Emma Hall", "email": "ehall@archetype.example"},
    {"id": 8, "code": "KH", "name": "KH", "contact": "Peter Long", "email": "plong@kh.example"},
    {"id": 9, "code": "MAT", "name": "Mattiolli", "contact": "Giulia Rossi", "email": "grossi@mattiolli.example"},
]

JOBS = [
    {"id": 101, "pub": 1, "no": "FNP-AGPCNP20", "title": "Family Nurse Practitioner Review", "author": "Multiple", "isbn": "978-1-56533-201-4", "pm": "Aravind K", "pages": 640, "stage": "Copyediting", "due": "2027-01-20"},
    {"id": 102, "pub": 1, "no": "ATI-MED-2041", "title": "Medical-Surgical Nursing 11e", "author": "ATI Team", "isbn": "978-1-56533-310-3", "pm": "Maha", "pages": 880, "stage": "Typesetting", "due": "2027-02-10"},
    {"id": 201, "pub": 2, "no": "Larson-Meyer_1881", "title": "Sports Nutrition for Vegetarians", "author": "Larson-Meyer", "isbn": "978-1-7182-1881-0", "pm": "Maha", "pages": 320, "stage": "Copyediting", "due": "2027-01-15"},
    {"id": 202, "pub": 2, "no": "Kahanov_18878", "title": "Athletic Training Clinical Skills", "author": "Kahanov", "isbn": "978-1-7182-1887-2", "pm": "Maha", "pages": 410, "stage": "Alt-text", "due": "2026-12-30"},
    {"id": 301, "pub": 3, "no": "JDB_11-2_1894", "title": "Journal of Dental Business 11(2)", "author": "Various", "isbn": "ISSN 2045-1894", "pm": "Gaja", "pages": 96, "stage": "Copyediting", "due": "2026-12-28"},
    {"id": 401, "pub": 4, "no": "OConnell_1879", "title": "Emergency Care Ethics", "author": "O'Connell", "isbn": "978-1-284-18790-2", "pm": "Karuna", "pages": 350, "stage": "Alt-text", "due": "2027-01-12"},
    {"id": 402, "pub": 4, "no": "Caroline_10E_1890", "title": "Emergency Care in the Streets 10e", "author": "Caroline", "isbn": "978-1-284-18901-2", "pm": "Karuna", "pages": 1980, "stage": "Tagging-SF", "due": "2027-03-01"},
    {"id": 501, "pub": 5, "no": "Zaidi_189320", "title": "Radar Signal Processing", "author": "Zaidi", "isbn": "978-1-63081-932-0", "pm": "Nandini", "pages": 450, "stage": "Alt-text", "due": "2027-01-25"},
    {"id": 502, "pub": 5, "no": "Waltz_190359", "title": "Information Warfare 3e", "author": "Waltz", "isbn": "978-1-63081-035-9", "pm": "Gaja", "pages": 390, "stage": "Copyediting", "due": "2027-01-30"},
    {"id": 601, "pub": 6, "no": "Kellar_ACSM_1885", "title": "ACSM's Exercise Testing", "author": "Kellar", "isbn": "978-1-975-1885-3", "pm": "Gaja", "pages": 720, "stage": "Copyediting", "due": "2027-02-20"},
    {"id": 701, "pub": 7, "no": "WaxResin_1899", "title": "Wax & Resin Art Techniques", "author": "Lee", "isbn": "978-1-910-1899-4", "pm": "Nandini", "pages": 208, "stage": "Copyediting", "due": "2027-01-10"},
    {"id": 801, "pub": 8, "no": "Daniel_190796", "title": "Clinical Kinesiology", "author": "Daniel", "isbn": "978-1-7182-0796-2", "pm": "Karuna", "pages": 300, "stage": "Tagging-SF", "due": "2027-01-14"},
    {"id": 901, "pub": 9, "no": "AM_Dec2026_19835", "title": "Architettura Moderna Dec 2026", "author": "Various", "isbn": "ISSN 1120-1983", "pm": "Karuna", "pages": 140, "stage": "Tagging-SF", "due": "2026-12-31"},
]

STAGES = [
    {"id": 1, "name": "Pre-editing"}, {"id": 2, "name": "Copyediting"}, {"id": 3, "name": "Indexing"},
    {"id": 4, "name": "Alt-text"}, {"id": 5, "name": "Tagging-SF"}, {"id": 6, "name": "Typesetting"},
    {"id": 7, "name": "Proofreading"}, {"id": 8, "name": "EPR"}, {"id": 9, "name": "Final Delivery"},
]

TEAMS = [
    {"id": "Editorial", "name": "Editorial", "manager_ids": [16], "manager": "Senthil M"},
    {"id": "Indexing", "name": "Indexing", "manager_ids": [16], "manager": "Senthil M"},
    {"id": "Accessibility", "name": "Accessibility", "manager_ids": [17], "manager": "Revathi S"},
    {"id": "Tagging", "name": "Tagging", "manager_ids": [17], "manager": "Revathi S"},
]

EMPLOYEES = [
    {"id": 1, "name": "Aravind K", "role": "Quality Analyst", "team": "QA"},
    {"id": 2, "name": "Madhu", "role": "Quality Analyst", "team": "QA"},
    {"id": 4, "name": "Ramya", "role": "Quality Analyst", "team": "QA"},
    {"id": 3, "name": "Maha", "role": "Project Manager", "team": "PM"},
    {"id": 5, "name": "Gaja", "role": "Project Manager", "team": "PM"},
    {"id": 6, "name": "Nandini", "role": "Project Manager", "team": "PM"},
    {"id": 7, "name": "Karuna", "role": "Project Manager", "team": "PM"},
    {"id": 16, "name": "Senthil M", "role": "Team Manager", "team": "Editorial"},
    {"id": 17, "name": "Revathi S", "role": "Team Manager", "team": "Accessibility"},
    {"id": 8, "name": "Praveen S", "role": "Team Lead", "team": "Tagging"},
    {"id": 13, "name": "Arun B", "role": "Team Lead", "team": "Editorial"},
    {"id": 9, "name": "Suresh R", "role": "Copyeditor", "team": "Editorial"},
    {"id": 10, "name": "Divya M", "role": "Copyeditor", "team": "Editorial"},
    {"id": 11, "name": "Kavin T", "role": "Indexer", "team": "Indexing"},
    {"id": 12, "name": "Priya L", "role": "Alt-text Writer", "team": "Accessibility"},
    {"id": 14, "name": "Lakshmi V", "role": "Tagger", "team": "Tagging"},
    {"id": 15, "name": "Admin User", "role": "Administrator", "team": "IT"},
]
