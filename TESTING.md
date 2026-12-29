# Phase 7 — Testing & Sign-off

This document is the test record for the EduNexus ERP redesign. It covers every visible button, tab, link, filter and icon per role, plus end-to-end, data-isolation, responsiveness and theme checks.

> **Note:** These tests require a live Firebase project with `firestore.rules` published and at least one admin account bootstrapped (see `docs/FIREBASE_SETUP.md`). I cannot run live browser tests against Firebase without credentials, so mark each item **Pass** or **Fail** after executing it yourself.

---

## 1. Button-by-Button Audit Table

Every visible interactive element must do something real. No `href="#"`, no empty handlers, no hard-coded demo numbers.

### 1.1 Public pages (no sign-in)

| Page | Element | Role | What it does | Pass/Fail |
|------|---------|------|--------------|-----------|
| index.html | Theme toggle | all | Switches light/dark theme, persists in localStorage | |
| index.html | Role tab: Student | all | Switches ID label to "Student ID", text input | |
| index.html | Role tab: Faculty | all | Switches ID label to "Faculty ID", text input | |
| index.html | Role tab: Admin | all | Switches ID label to "Email", email input | |
| index.html | Login form submit | student/faculty/admin | Validates, calls `Auth.loginWithId` or `Auth.loginWithEmail`, redirects to dashboard | |
| index.html | Forgot password | all | Looks up `loginIds/{ID}` (or uses email for admin), sends password reset email | |
| index.html | Google Sign-In | all | Popup OAuth; new users → register.html, existing → dashboard | |
| index.html | Create account link | all | Navigates to register.html | |
| register.html | Theme toggle | all | Switches light/dark theme | |
| register.html | Password toggle (eye/lock) | all | Toggles password visibility | |
| register.html | Register form submit | student | Validates, calls `Auth.register` (Auth-first atomic batch), redirects to dashboard | |
| register.html | Google signup (when redirected) | student | Hides password row, pre-fills email/name, calls `Auth.completeGoogleProfile` | |
| register.html | Sign in link | all | Navigates to index.html | |
| register.html | Privacy policy link | all | Navigates to pages/privacy.html | |

### 1.2 Top bar shell (all authenticated pages)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Brand pill (EduNexus logo) | all | Navigates to dashboard.html | |
| Nav pill item (Overview/Students/...) | all | Navigates to that role's page; active item is black pill | |
| "More" dropdown | all | Shows remaining nav items under a toggle | |
| Filter icon | all | Opens semester/course/department popover; Apply writes to sessionStorage and dispatches `erp:filters-change` | |
| Filter Reset | all | Clears filters, re-renders page | |
| Filter Apply | all | Saves filters, applies to current page tables/charts | |
| Bell icon | all | Opens notices popover with unread count badge | |
| Mark all read | all | Marks all notices as read in localStorage, hides badge | |
| Notice item in bell | all | Navigates to notices.html, marks that notice read | |
| Profile chip | all | Opens account menu | |
| My profile | all | Opens profile modal (or navigates to profile.html) | |
| Change password | all | Opens change-password modal (calls `Auth.changePassword`) | |
| Theme (menu item) | all | Toggles light/dark theme | |
| Privacy policy | all | Navigates to pages/privacy.html | |
| Log out | all | Calls `Auth.logout()`, redirects to index.html | |
| Action button (primary) | admin | "Export CSV" — exports current page table | |
| Action button (primary) | faculty | "Mark attendance" — navigates to attendance.html | |
| Action button (primary) | student | "Download report" — triggers `window.print()` | |
| Search icon (admin/faculty only) | admin/faculty | Opens global search modal searching students/faculty/courses | |
| Mobile nav toggle (hamburger) | all | Opens slide-in mobile navigation | |
| Mobile nav links | all | Navigates to pages; closes drawer | |
| Mobile theme toggle | all | Toggles theme | |
| Mobile logout | all | Logs out | |

### 1.3 Dashboard (dashboard.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Semester selector | all | Filters all cards/charts/next steps via `erp:filters-change` | |
| Gradient cards (4 per role) | all | Read-only stats from Firestore; attendance card shows band chip | |
| Score card | admin | Fee collection % with formula tooltip | |
| Score card | faculty | Overall class attendance % with formula tooltip | |
| Score card | student | Academic score /100 with 50/35/15 formula tooltip | |
| Donut chart | admin | Fee status: paid/partial/unpaid with center total | |
| Donut chart | faculty | Student attendance distribution: safe/shortage/critical | |
| Donut chart | student | Subjects by attendance band | |
| Attendance band bar | admin | Critical <50% / Shortage 50–74% / Safe ≥75% markers + pointer | |
| Next steps items | all | Each has a "Go/View/Submit" button linking to the relevant page | |
| Campus hotspot 1 | all | Clickable circle linking to a page (Students/Faculty/Courses etc.) | |
| Campus hotspot 2 | all | Clickable circle linking to a page | |
| Campus hotspot 3 | all | Clickable circle linking to a page | |
| Heatmap card (student only) | student | 20-week calendar heatmap; hover shows date/subject counts | |
| Monthly attendance chart | student | Bar chart of attendance % by month | |
| Average marks trend | student | Line chart | |
| Last 4 test scores | student | Horizontal bar (lollipop) chart | |
| Info icon on score card | all | Shows formula in tooltip/title | |

### 1.4 Students (students.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Search input | all | Filters student table by name/ID/email | |
| Course filter dropdown | all | Filters table by course; populates from data | |
| Export CSV | admin/faculty | Downloads students.csv with readable headers | |
| Add Student | admin | Opens add-student modal | |
| View (name link / eye icon) | all | Opens profile modal with attendance/grades/fees + heatmap | |
| Edit | admin | Opens edit-student modal (email read-only) | |
| Delete | admin | Confirmation dialog → disables Auth account, deletes record, removes loginIds | |
| Student modal: Cancel | all | Closes modal | |
| Student modal: Save Student | admin | Validates phone, creates or updates student via `Auth.adminCreateAccount` / `Store.updateItem` | |

### 1.5 Faculty (faculty.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Search input | admin | Filters faculty table | |
| Export CSV | admin | Downloads faculty.csv | |
| Add Faculty | admin | Opens add-faculty modal | |
| View | admin | Opens faculty profile modal (subjects, dept, contact) | |
| Edit | admin | Opens edit-faculty modal (subjects multi-select) | |
| Delete | admin | Confirmation → disables account, deletes record, removes loginIds | |
| Faculty modal: Cancel | all | Closes modal | |
| Faculty modal: Save Faculty | admin | Validates phone/subjects, creates/updates faculty | |

### 1.6 Courses (courses.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Search input | all | Filters course table | |
| Add Course | admin | Opens add-course modal | |
| Edit | admin | Opens edit-course modal | |
| Delete | admin | Confirmation → deletes course | |
| Course modal: Cancel | all | Closes modal | |
| Course modal: Save Course | admin | Creates/updates course | |

### 1.7 Attendance (attendance.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Subject dropdown | faculty | Filters to assigned subjects only | |
| Date picker | faculty | Defaults to today (IST), max today | |
| Student status cards | faculty | Click Present/Absent/Late per student | |
| Submit Attendance | faculty | Batched write with fixed doc IDs (`studentId__subject__date`) | |
| Mark All Present | faculty | Sets all visible students to present, then submit | |
| Subject/Date filter | admin | Filters attendance report table | |
| Report table | admin/faculty | Read-only attendance records | |

### 1.8 Grades (grades.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Subject dropdown | faculty/admin | Faculty sees only assigned subjects | |
| Exam type dropdown | faculty/admin | Mid-Term / End-Term / Quiz / Supplementary | |
| Student grid | faculty/admin | Marks inputs (0–100 integers) per student | |
| Save grades | faculty/admin | Batched write with fixed doc IDs (`studentId__subject__examType`) | |
| Student transcript view | student | Read-only own grades with letter grade badges | |

### 1.9 Exams (exams.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Search input | all | Filters exam table | |
| Schedule Exam | admin/faculty | Opens exam modal (faculty limited to assigned subjects) | |
| Edit | admin/faculty | Opens edit exam modal | |
| Delete | admin/faculty | Confirmation → deletes exam | |
| Exam modal: Cancel | all | Closes modal | |
| Exam modal: Save | admin/faculty | Creates/updates exam with course + semester | |
| Upcoming-first sort | all | Past exams shown with reduced opacity | |

### 1.10 Timetable (timetable.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Add Slot | admin/faculty | Opens add-slot modal | |
| + button on empty cell | admin/faculty | Opens add-slot modal pre-filled with day/slot | |
| Edit on slot | admin/faculty | Opens edit-slot modal | |
| Slot modal: Cancel | all | Closes modal | |
| Slot modal: Save Slot | admin/faculty | Validates course/semester; checks room/faculty/class clashes; batched write | |
| Slot modal: Delete Slot | admin/faculty | Confirmation → deletes slot | |
| Student view | student | Read-only grid filtered by own course + semester | |

### 1.11 Assignments (assignments.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Create Assignment | admin/faculty | Opens create-assignment modal | |
| New Submission | student | Opens submit-assignment modal | |
| Submit / Resubmit / Update link | student | Opens submit modal for selected assignment | |
| Edit | admin/faculty | Opens edit-assignment modal | |
| Delete | admin | Confirmation → deletes assignment + submissions | |
| Review | admin/faculty | Opens review modal (marks + feedback + status) | |
| View brief link | all | Opens https:// Drive link in new tab | |
| Submit modal: Cancel | all | Closes modal | |
| Submit modal: Submit Now | student | Validates https link, creates submission (doc ID `assignmentId__studentId`) | |
| Create modal: Cancel | all | Closes modal | |
| Create modal: Create/Update Assignment | admin/faculty | Saves assignment to Firestore | |
| Review modal: Cancel | all | Closes modal | |
| Review modal: Save Review | admin/faculty | Validates marks 0–100 for Reviewed, feedback for Resubmit; updates submission | |

### 1.12 Fees (fees.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Search input | admin/student | Filters fee table | |
| Export CSV | admin | Downloads fees.csv with readable headers, formula-injection guarded | |
| Add Fee | admin | Opens add-fee modal | |
| Fee modal: Cancel | all | Closes modal | |
| Fee modal: Save Fee | admin | Creates/updates fee record | |
| Student view | student | Read-only own fees with status badge | |

### 1.13 Heatmaps (heatmaps.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Heatmap grid | student | Calendar heatmap for own data (20 weeks or selected semester) | |
| Hover / tap / focus | student | Shows date, classes attended/total, subjects | |
| Subject filter | student | Filters heatmap by subject | |
| Summary stats | student | Current streak, longest streak, attendance % | |

### 1.14 Notices (notices.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Post Notice | admin/faculty | Opens create-notice modal | |
| Edit notice | admin/faculty (author only) | Opens edit-notice modal | |
| Delete notice | admin/faculty (author only) | Confirmation → deletes notice | |
| Notice modal: Cancel | all | Closes modal | |
| Notice modal: Publish/Update | admin/faculty | Creates/updates notice with audience targeting | |
| Audience dropdown | admin/faculty | All / Course / Semester; shows relevant value select | |
| Read status | student | Unread notices show dot; read status tracked per user | |

### 1.15 Profile (profile.html)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Change password | all | Opens password modal | |
| Theme toggle | all | Toggles light/dark theme | |
| Privacy policy | all | Navigates to privacy.html | |
| Password modal: Cancel | all | Closes modal | |
| Password modal: Update password | all | Calls `Auth.changePassword` (reauthenticates) | |

### 1.16 Report Card (report.html — student only)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Print / Save as PDF | student | Triggers `window.print()`; print CSS hides chrome | |

### 1.17 Fee Receipt (fee-receipt.html — admin/student)

| Element | Role | What it does | Pass/Fail |
|---------|------|--------------|-----------|
| Print / Save as PDF | admin/student | Triggers `window.print()`; print CSS hides chrome | |

---

## 2. End-to-End Test Scenario

Execute in this order, preferably across **two different browsers** (to simulate different devices):

| Step | Actor | Action | Expected result | Pass/Fail |
|------|-------|--------|-----------------|-----------|
| 1 | Admin | Sign in as admin | Sees College Overview dashboard; action button = "Export CSV" | |
| 2 | Admin | Students → Add Student | Creates student: name, ID, email, password, course, semester, phone | |
| 3 | Admin | Faculty → Add Faculty | Creates faculty: name, ID, email, password, department, assigns subjects | |
| 4 | Faculty | Sign in as faculty | Sees Faculty Overview; action button = "Mark attendance"; only own subjects shown | |
| 5 | Faculty | Attendance → select subject + date | Grid loads students in that subject's courses/semesters | |
| 6 | Faculty | Mark students Present/Absent → Submit Attendance | Toast "Attendance saved"; records written with fixed doc IDs | |
| 7 | Faculty | Assignments → Create Assignment | Posts assignment with title, subject, course, semester, due date, Drive link | |
| 8 | Student | Sign in as the new student (different browser) | Sees Student Overview; academic score computes; next steps show the new assignment | |
| 9 | Student | Assignments → New Submission | Selects assignment, pastes https:// Drive link, submits | |
| 10 | Faculty | Assignments → Review | Opens submission, enters marks + feedback, sets "Reviewed" | |
| 11 | Student | Refresh Assignments / Grades | Sees "Reviewed" status, marks, and feedback | |
| 12 | Student | Dashboard → Download report | `window.print()` opens print dialog with report card | |
| 13 | Admin | Fees → Add Fee | Creates fee record for the student (expected, collected, status) | |
| 14 | Student | Dashboard | Fee balance card shows correct INR amount | |

---

## 3. Data Isolation Test

**Goal:** A student must not be able to read or modify another student's data, even from the browser console.

| Test | Action | Expected result | Pass/Fail |
|------|--------|-----------------|-----------|
| 3.1 | Sign in as student A | `Auth.currentUser()` returns student A's profile | |
| 3.2 | Console: `Store.getItems('students')` | Should throw permission-denied (students list is admin/faculty only) | |
| 3.3 | Console: `Store.getItemById('students', '<student-B-uid>')` | Should return null (permission denied) | |
| 3.4 | Console: `Store.queryWhere('grades', 'studentId', '==', '<student-B-uid>')` | Should return only student A's grades (or empty) | |
| 3.5 | Console: `Store.setItem('grades', '<any-doc-id>', {studentId: '<student-B>', marks: 100})` | Should throw permission-denied | |
| 3.6 | Sign in as student B | Student B cannot see student A's attendance/grades/fees on dashboard | |
| 3.7 | Faculty | Faculty cannot see grades/attendance for subjects not assigned to them | |
| 3.8 | Faculty | Faculty cannot access fees page (toolbar hidden; rules deny read) | |

---

## 4. Responsiveness & Theme Tests

| Test | Viewport | Theme | What to check | Pass/Fail |
|------|----------|-------|---------------|-----------|
| 4.1 | 360px | Light | Mobile nav drawer opens; cards stack; tables scroll horizontally | |
| 4.2 | 360px | Dark | Same as 4.1 in dark theme; colors invert correctly | |
| 4.3 | 768px | Light | Nav pill hidden; mobile toggle shows; grid-2 stacks to 1 column | |
| 4.4 | 768px | Dark | Same as 4.3 in dark theme | |
| 4.5 | 1440px | Light | Full desktop layout; all cards side-by-side; top bar sticky | |
| 4.6 | 1440px | Dark | Same as 4.5 in dark theme | |
| 4.7 | Any | Light → Dark | Toggle persists on refresh; all gradient cards remain readable | |

---

## 5. Console & Error Checks

| Check | What to verify | Pass/Fail |
|-------|----------------|-----------|
| 5.1 | No console errors on any page load (all three roles) | |
| 5.2 | No unhandled promise rejections | |
| 5.3 | Every list/card has loading state → success or error state | |
| 5.4 | Error states show a working Retry button | |
| 5.5 | Empty states show helpful messages (not blank screens) | |
| 5.6 | All user-entered values escaped (no raw innerHTML of user data) | |
| 5.7 | All external links are https:// only (safeUrl guard) | |
| 5.8 | CSV exports use readable names/IDs, not raw document IDs | |
| 5.9 | CSV values guarded against formula injection (`=`, `+`, `-`, `@`, tab) | |

---

## 6. Known Items to Verify Manually

- **Firestore rules must be published** before testing — the app will throw permission-denied errors otherwise (see `docs/FIREBASE_SETUP.md`).
- **Admin account must be bootstrapped manually** in Firebase Console (no public admin sign-up).
- **Backfill**: after publishing rules, sign in as admin once to create missing `loginIds/{ID}` documents for legacy students/faculty.
- **Heatmap dates use IST** — `Utils.today()` returns Asia/Kolkata date.
- **Phone format**: +91 followed by 10 digits (6–9 start).
- **Print/Save as PDF**: uses browser print; gradient cards print with `print-color-adjust: exact`.

---

## Sign-off

| Role | Tester | Date | All Pass? |
|------|--------|------|-----------|
| Admin | | | ☐ |
| Faculty | | | ☐ |
| Student | | | ☐ |

**Blockers / notes:**

---
