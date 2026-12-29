# EduNexus ERP — Firebase Setup & Security Rules

This document explains how to set up Firebase Authentication/Firestore from scratch, how to deploy `firestore.rules`, and how to seed data manually. The app no longer auto-seeds demo data or ships demo passwords.

## 1. Firebase project basics

1. Create (or open) the Firebase project used in `assets/js/firebase-config.js` (`college-erp-a2a99` in the current config).
2. In **Build → Authentication → Sign-in method**, enable:
   - **Email/Password**
   - **Google** (set a support email)
3. In **Authentication → Settings → Authorized domains**, make sure the domain you host the app from is listed (`localhost` is there by default).

## 2. Publish the security rules

`firestore.rules` in the repository root is the source of truth. It is **not** deployed automatically by the web app.

### Option A — Firebase Console
1. Open **Firestore Database → Rules**.
2. Replace the contents with the full text of `firestore.rules` from this repo.
3. Click **Publish**.

### Option B — Firebase CLI
```bash
npm install -g firebase-tools
firebase login
firebase init firestore   # choose existing project, keep rules file name firestore.rules
firebase deploy --only firestore:rules --project college-erp-a2a99
```

All client queries use equality filters only (no `orderBy`/range combinations), so Firestore's automatic single-field indexes are sufficient and no composite indexes are required.

> Publish rules only after creating your admin account (step 3). If you publish first, you can still create the admin in the console because the console bypasses rules.

## 3. Create the first admin (manual bootstrap)

There is no public admin sign-up. Create the first administrator manually:

1. **Authentication → Users → Add user**: enter the admin email and a strong password. Copy the generated **UID**.
2. **Firestore → Start collection `users`** → create a document whose **Document ID is that UID** with fields:
   - `uid`: the same UID (string)
   - `email`: admin email (string)
   - `name`: e.g. `Administrator` (string)
   - `role`: `admin` (string)

Sign in through the **Admin** tab on the login page with that email and password.

## 4. Backfill existing records (`loginIds` + profile mirror)

Student/Faculty ID sign-in looks up `loginIds/{STUDENT_OR_FACULTY_ID}` (single-document read only, no collection listing). Existing students/faculty created before this change may not have a `loginIds` document yet.

- **Automatic:** every time an admin signs in, `Auth.backfillLoginIds()` runs with admin privileges. It:
  - creates a missing `loginIds/{ID}` document for each `students`/`faculty` record that has a linked `users` account,
  - mirrors `course`/`semester`/`name` from `students`/`faculty` records into the linked `users/{uid}` profile (students need `course`/`semester` on their profile for assignment access rules).
- **Manual alternative:** sign in as admin once after publishing the rules, or create the `loginIds` documents yourself in the console:
  - Document ID: uppercase Student/Faculty ID (e.g. `STU001`), fields: `email`, `role` (`student` or `faculty`), `uid` (linked Firebase Auth UID), `name`.
- Legacy records whose `users.linkedId` points at `students/{docId}` / `faculty/{docId}` (e.g. `s1`, `f1`) continue to work; new accounts created through the app use `uid` as both `linkedId` and the student/faculty document ID.

## 5. Manual seeding (no demo passwords shipped)

`data/seed.js` and its automatic seeding calls were removed. Seed data only through the Admin UI or Firebase Console:

1. Sign in as admin.
2. **Courses:** add courses first (code, name, credits, semester, department, assigned faculty).
3. **Faculty:** add faculty members, choose a password at creation time, and assign subjects. This creates the Auth user, `users/{uid}` (role `faculty`, `linkedId` = UID), `faculty/{uid}` and `loginIds/{FACULTY_ID}`.
4. **Students:** add students, choose a password at creation time, and set course/semester. This creates the Auth user, `users/{uid}` (role `student`, `linkedId` = UID), `students/{uid}` and `loginIds/{STUDENT_ID}`.
5. Add timetable slots, exams, fees, assignments, and attendance as needed.

Students may also self-register at `register.html` (email/password or Google). Self-registration always writes role `student`, sets `linkedId` to the Auth UID, stores the record at `students/{uid}`, and claims the chosen `loginIds/{STUDENT_ID}` atomically with the Auth-first flow.

## 6. Security model summary (`firestore.rules`)

| Collection | Read | Write |
| --- | --- | --- |
| `users` | Own document or admin | Admin; self sign-up may only create `role: student`, `linkedId == uid`; nobody can change own `role`/`linkedId`/`disabled` |
| `loginIds` | Single-document `get` allowed pre-auth; `list` admin only | Admin; student may claim an ID pointing at their own UID during registration |
| `students` | Admin, faculty, or own document | Admin; self-registration creates own `students/{uid}`; student may only update `phone`/`updatedAt` on own record |
| `faculty` | Any active signed-in user | Admin only |
| `courses` | Any active signed-in user | Admin only |
| `attendance` | Admin; faculty for assigned subjects; student own | Admin; faculty only for assigned subjects |
| `grades` | Admin; faculty for assigned subjects; student own | Admin; faculty only for assigned subjects |
| `fees` | Admin; student own | Admin only (faculty denied) |
| `assignments` | Admin; faculty assigned subjects; student own course | Admin; faculty only assigned subjects |
| `submissions` | Admin; faculty assigned subjects; student own | Student may create/resubmit own (`https://` link only, assignment must match own course+semester); faculty may review only in assigned subjects; delete admin only |
| `timetable`, `exams` | Any active signed-in user | Admin; faculty only assigned subjects (faculty-created slots must use own `facultyId`) |
| `notices` | Any active signed-in user | Admin; faculty own notices |
| `_meta` | Admin | Admin |

Additional guarantees:
- Every rule starts from `isActive()`: a `users/{uid}` profile must exist and `disabled` must not be `true`.
- **Deleting** a student/faculty member disables their linked `users` account (`disabled: true`), deletes the roster document and removes the `loginIds` entry. The disabled account is rejected by the login flow, `Auth.guard`, and rules.
- Attendance/grades/assignment submissions use deterministic document IDs (`studentId__subject__date`, `studentId__subject__examType`, `assignmentId__studentId`), written through batched writes.
- Old timetable/exam documents without `course`/`semester` remain in Firestore; students filter by their own course/semester, so edit those legacy docs once as admin to fill in course/semester.

## 7. Notes on indexes and limits

- Client queries use equality filters only (including the two-field `course` + `semester` filters on `assignments`, `timetable` and `exams`), which Firestore serves with its automatic single-field indexes; no composite indexes are required.
- `loginIds` gets are pre-auth; never add list/query access for non-admins.
- If you already have live demo data (`STU001`, `FAC001`, etc.), you can either keep it (admin sees it; backfill creates `loginIds`) or remove it manually in the Firebase Console. Nothing is deleted automatically.
