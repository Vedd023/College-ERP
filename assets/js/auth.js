/**
 * College ERP — Authentication (Firebase)
 * Firebase Auth with Email/Password + Google Sign-In.
 *
 * Security model:
 * - Student/Faculty ID login resolves the email through loginIds/{ID} (single-doc get only).
 * - Self-registration always creates role "student" with linkedId == own UID, writing
 *   users/{uid}, students/{uid} and loginIds/{studentId} in one atomic batch (Auth first).
 * - Admin-created accounts write users/{uid}, students|faculty/{uid} and loginIds/{ID} atomically.
 * - Disabled accounts are signed out and rejected by Auth.guard and Firestore rules.
 */
const Auth = (() => {
  let _cachedUser = null;
  const ts = () => firebase.firestore.FieldValue.serverTimestamp();

  /** Get cached current user (synchronous, available after guard resolves) */
  function currentUser() { return _cachedUser; }

  /** Check role */
  function hasRole(role) { return !!_cachedUser && _cachedUser.role === role; }

  /** Get base path depending on page location */
  function getBasePath() {
    return window.location.pathname.includes('/pages/') ? '../' : './';
  }

  function normalizeLoginId(id) {
    return String(id == null ? '' : id).trim().toUpperCase();
  }

  function _disabledMessage() {
    return 'This account has been disabled. Please contact the administration.';
  }

  /** Map Firebase Auth / Firestore errors to friendly messages. */
  function friendlyError(err, fallback = 'Something went wrong. Please try again.') {
    if (!err) return fallback;
    const code = err.code || '';
    const map = {
      'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
      'auth/invalid-email': 'Enter a valid email address.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/user-not-found': 'Incorrect email/ID or password.',
      'auth/wrong-password': 'Incorrect email/ID or password.',
      'auth/invalid-credential': 'Incorrect email/ID or password.',
      'auth/invalid-login-credentials': 'Incorrect email/ID or password.',
      'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
      'auth/network-request-failed': 'Network error. Check your internet connection and try again.',
      'auth/user-disabled': 'This account has been disabled. Please contact the administration.',
      'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
      'auth/popup-blocked': 'Your browser blocked the Google sign-in popup. Allow popups and try again.',
      'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
      'auth/credential-already-in-use': 'This Google account is already linked to another user.',
      'auth/requires-recent-login': 'Please sign in again and retry this action.',
      'permission-denied': 'Permission denied. Make sure the Firestore security rules have been published for this project.'
    };
    return map[code] || (err && err.message) || (typeof err === 'string' ? err : '') || fallback;
  }

  /** Load users/{uid} and enrich student profiles with their student record. */
  async function _getProfile(uid) {
    let profile = null;
    try {
      const doc = await db.collection('users').doc(uid).get();
      if (!doc.exists) return null;
      profile = { id: doc.id, ...(doc.data() || {}) };
    } catch (_) {
      return null;
    }
    if (profile.role === 'student' && profile.linkedId) {
      try {
        const sdoc = await db.collection('students').doc(String(profile.linkedId)).get();
        if (sdoc.exists) {
          const s = sdoc.data() || {};
          profile.student = { id: sdoc.id, ...s };
          // Student record is the source of truth for display and course/semester context.
          if (s.course) profile.course = s.course;
          if (s.semester !== undefined && s.semester !== null && s.semester !== '') {
            profile.semester = String(s.semester);
          }
          if (s.name) profile.name = s.name;
          if (s.studentId) profile.studentIdLabel = s.studentId;
          if (s.email) profile.email = profile.email || s.email;
        }
      } catch (_) { /* record may be unavailable before rules/migration */ }
    }
    return profile;
  }

  async function _touchLastLogin(uid) {
    try { await db.collection('users').doc(uid).update({ lastLogin: ts() }); } catch (_) { /* non-critical */ }
  }

  async function _signOutAndThrow(message) {
    try { await auth.signOut(); } catch (_) {}
    _cachedUser = null;
    throw new Error(message);
  }

  /** Login with email & password. Optionally enforce the expected role (e.g. admin tab). */
  async function loginWithEmail(email, password, expectedRole) {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) throw new Error('Enter your email address.');
    if (!password) throw new Error('Enter your password.');
    let cred;
    try {
      cred = await auth.signInWithEmailAndPassword(cleanEmail, password);
    } catch (err) {
      throw new Error(friendlyError(err, 'Incorrect email/ID or password.'));
    }
    const profile = await _getProfile(cred.user.uid);
    if (!profile) {
      await _signOutAndThrow('No user profile was found for this account. Please contact the administration.');
    }
    if (profile.disabled === true) {
      await _signOutAndThrow(_disabledMessage());
    }
    if (expectedRole && profile.role !== expectedRole) {
      const label = expectedRole === 'admin' ? 'an administrator' : `a ${expectedRole}`;
      await _signOutAndThrow(`This account is not registered as ${label}.`);
    }
    await _touchLastLogin(cred.user.uid);
    profile.lastLogin = new Date();
    _cachedUser = profile;
    if (profile.role === 'admin') {
      try { await backfillLoginIds(); } catch (err) { console.warn('loginIds backfill skipped:', err && err.message); }
    }
    return profile;
  }

  /** Login with Google (one-click popup) */
  async function loginWithGoogle() {
    const provider = new firebase.auth.GoogleAuthProvider();
    let result;
    try {
      result = await auth.signInWithPopup(provider);
    } catch (err) {
      throw new Error(friendlyError(err, 'Google sign-in failed. Please try again.'));
    }
    const profile = await _getProfile(result.user.uid);
    if (!profile) {
      return { isNew: true, uid: result.user.uid, email: result.user.email, name: result.user.displayName || '' };
    }
    if (profile.disabled === true) {
      await _signOutAndThrow(_disabledMessage());
    }
    await _touchLastLogin(result.user.uid);
    profile.lastLogin = new Date();
    _cachedUser = profile;
    return profile;
  }

  /** Login using Student/Faculty ID instead of email (loginIds get lookup only). */
  async function loginWithId(role, id, password) {
    const label = role === 'faculty' ? 'Faculty' : 'Student';
    const key = normalizeLoginId(id);
    if (!key) throw new Error(`Enter your ${label} ID`);
    if (!password) throw new Error('Enter your password');
    let doc;
    try {
      doc = await db.collection('loginIds').doc(key).get();
    } catch (err) {
      throw new Error(friendlyError(err, `Could not verify your ${label} ID. Please try again.`));
    }
    if (!doc.exists) throw new Error(`Invalid ${label} ID`);
    const data = doc.data() || {};
    if (data.role && data.role !== role) {
      throw new Error(`This ID is not registered as a ${label.toLowerCase()}.`);
    }
    if (!data.email) {
      throw new Error(`No email is associated with this ${label} ID. Please contact the administration.`);
    }
    return loginWithEmail(data.email, password, role);
  }

  /** Build common self-registration documents (student-only). */
  function _buildStudentRecords(uid, tokenEmail, studentData) {
    const data = studentData || {};
    const studentId = normalizeLoginId(data.studentId);
    if (!studentId) throw new Error('Student ID is required');
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Full name is required');
    const course = String(data.course || '').trim();
    const semester = String(data.semester || '').trim();
    if (!course) throw new Error('Course is required');
    if (!semester) throw new Error('Semester is required');
    const rawPhone = String(data.phone || '').trim();
    const phone = typeof Utils !== 'undefined' ? Utils.normalizePhone(rawPhone) : rawPhone;
    if (typeof Utils !== 'undefined' && !Utils.isValidPhone(phone)) {
      throw new Error('Enter a valid 10-digit Indian mobile number');
    }
    const gender = String(data.gender || '').trim();
    const userData = {
      uid, email: tokenEmail, name, role: 'student', linkedId: uid,
      course, semester, createdAt: ts()
    };
    const studentDocData = {
      uid, linkedId: uid, studentId, name, course, semester, email: tokenEmail,
      phone, gender, createdAt: ts()
    };
    const loginDocData = {
      loginId: studentId, email: tokenEmail, role: 'student', uid, name, createdAt: ts()
    };
    return { studentId, userData, studentDocData, loginDocData };
  }

  /** Write self-registration docs atomically. */
  async function _commitSelfRegistration(uid, tokenEmail, studentId, userData, studentDocData, loginDocData) {
    const batch = db.batch();
    batch.set(db.collection('users').doc(uid), userData);
    batch.set(db.collection('students').doc(uid), studentDocData);
    batch.set(db.collection('loginIds').doc(studentId), loginDocData);
    try {
      await batch.commit();
    } catch (err) {
      if (err && err.code === 'permission-denied') {
        // Could be a race on the login ID or missing/old security rules.
        let taken = false;
        try {
          const check = await db.collection('loginIds').doc(studentId).get();
          taken = check.exists;
        } catch (_) {}
        if (taken) throw new Error('This Student ID is already registered. Try signing in instead.');
        throw new Error('Registration was blocked. Make sure firestore.rules are published, then try again.');
      }
      throw new Error(friendlyError(err, 'Could not complete registration. Please try again.'));
    }
  }

  /** Register a new student account (email/password) — Auth first, then atomic Firestore batch. */
  async function register(email, password, studentData) {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) throw new Error('Email is required');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
    const studentId = normalizeLoginId(studentData && studentData.studentId);
    if (!studentId) throw new Error('Student ID is required');

    // Pre-auth single-document get on loginIds is permitted by rules.
    const existing = await db.collection('loginIds').doc(studentId).get();
    if (existing.exists) throw new Error('This Student ID is already registered. Try signing in instead.');

    let cred;
    try {
      cred = await auth.createUserWithEmailAndPassword(cleanEmail, password);
    } catch (err) {
      throw new Error(friendlyError(err, 'Could not create your account.'));
    }
    const uid = cred.user.uid;
    const tokenEmail = cred.user.email || cleanEmail;

    try {
      const records = _buildStudentRecords(uid, tokenEmail, studentData);
      await _commitSelfRegistration(uid, tokenEmail, records.studentId, records.userData, records.studentDocData, records.loginDocData);
      try { await cred.user.updateProfile({ displayName: records.userData.name }); } catch (_) {}
      _cachedUser = { id: uid, ...records.userData, student: { id: uid, ...records.studentDocData } };
      return _cachedUser;
    } catch (err) {
      // Roll back the just-created Auth user so the email can be retried.
      try { await cred.user.delete(); } catch (_) {}
      try { await auth.signOut(); } catch (_) {}
      _cachedUser = null;
      throw err instanceof Error ? err : new Error(friendlyError(err, 'Could not complete registration.'));
    }
  }

  /** Complete profile for a first-time Google sign-in user (student-only). */
  async function completeGoogleProfile(uid, email, studentData) {
    const current = auth.currentUser;
    if (!current) throw new Error('Your Google sign-in expired. Please sign in with Google again.');
    if (uid && current.uid !== uid) throw new Error('The signed-in Google account changed. Please sign in with Google again.');
    const realUid = current.uid;
    const tokenEmail = current.email || String(email || '').trim();

    let existingProfile;
    try {
      existingProfile = await db.collection('users').doc(realUid).get();
    } catch (err) {
      throw new Error(friendlyError(err, 'Could not verify your account. Please try again.'));
    }
    if (existingProfile.exists) throw new Error('A profile already exists for this account. Please sign in.');

    const records = _buildStudentRecords(realUid, tokenEmail, studentData);
    const existingId = await db.collection('loginIds').doc(records.studentId).get();
    if (existingId.exists) throw new Error('This Student ID is already registered. Try signing in instead.');

    await _commitSelfRegistration(realUid, tokenEmail, records.studentId, records.userData, records.studentDocData, records.loginDocData);
    try { await current.updateProfile({ displayName: records.userData.name }); } catch (_) {}
    _cachedUser = { id: realUid, ...records.userData, student: { id: realUid, ...records.studentDocData } };
    return _cachedUser;
  }

  /** Check whether a Student/Faculty ID is already claimed. */
  async function loginIdExists(id) {
    const key = normalizeLoginId(id);
    if (!key) return false;
    try {
      const doc = await db.collection('loginIds').doc(key).get();
      return doc.exists;
    } catch (_) {
      return false;
    }
  }

  /** Move a loginIds record when an admin renames a Student/Faculty ID. */
  async function moveLoginId(oldId, newId, patch = {}) {
    const oldKey = normalizeLoginId(oldId);
    const newKey = normalizeLoginId(newId);
    if (!newKey) return false;
    if (!oldKey || oldKey === newKey) {
      if (oldKey === newKey && Object.keys(patch).length) {
        try { await db.collection('loginIds').doc(newKey).set(patch, { merge: true }); } catch (_) {}
      }
      return false;
    }
    let oldDoc;
    try { oldDoc = await db.collection('loginIds').doc(oldKey).get(); } catch (_) { return false; }
    if (!oldDoc.exists) return false;
    const newDoc = await db.collection('loginIds').doc(newKey).get();
    if (newDoc.exists) throw new Error(`The ID ${newKey} is already in use by another account.`);
    const batch = db.batch();
    batch.set(db.collection('loginIds').doc(newKey), { ...(oldDoc.data() || {}), ...patch });
    batch.delete(db.collection('loginIds').doc(oldKey));
    await batch.commit();
    return true;
  }

  /**
   * Admin creates an account for a student or faculty member.
   * Uses a secondary Firebase app so the admin stays signed in.
   * Atomically writes users/{uid}, students|faculty/{uid} and loginIds/{loginId}.
   */
  async function adminCreateAccount(email, password, options = {}) {
    const cleanEmail = String(email || '').trim();
    const role = options.role;
    const name = String(options.name || '').trim();
    const key = normalizeLoginId(options.loginId);
    const record = { ...(options.record || {}) };
    const profileExtra = { ...(options.profile || {}) };
    if (!['student', 'faculty'].includes(role)) throw new Error('Invalid account role.');
    if (!cleanEmail) throw new Error('Email is required.');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
    if (!name) throw new Error('Full name is required.');
    if (!key) throw new Error(role === 'student' ? 'Student ID is required.' : 'Faculty ID is required.');

    const existing = await db.collection('loginIds').doc(key).get();
    if (existing.exists) throw new Error(`The ${role === 'student' ? 'Student' : 'Faculty'} ID ${key} is already in use.`);

    let secondaryApp;
    try {
      secondaryApp = firebase.app('SecondaryApp');
    } catch (e) {
      secondaryApp = firebase.initializeApp(firebaseConfig, 'SecondaryApp');
    }

    let cred = null;
    try {
      cred = await secondaryApp.auth().createUserWithEmailAndPassword(cleanEmail, password);
      const newUid = cred.user.uid;
      const collection = role === 'student' ? 'students' : 'faculty';
      const idField = role === 'student' ? 'studentId' : 'facultyId';
      const cleanRecord = { ...record };
      delete cleanRecord.id;
      delete cleanRecord.password;
      delete cleanRecord.uid;
      delete cleanRecord.linkedId;
      cleanRecord[idField] = key;
      cleanRecord.name = name;
      cleanRecord.email = cleanEmail;
      if (cleanRecord.phone !== undefined && typeof Utils !== 'undefined') {
        cleanRecord.phone = Utils.normalizePhone(cleanRecord.phone);
      }
      if (role === 'student') {
        cleanRecord.course = String(cleanRecord.course || '').trim();
        cleanRecord.semester = String(cleanRecord.semester || '').trim();
      } else {
        cleanRecord.subjects = Array.isArray(cleanRecord.subjects) ? cleanRecord.subjects : [];
      }
      cleanRecord.uid = newUid;
      cleanRecord.linkedId = newUid;
      cleanRecord.createdAt = ts();

      const userProfile = {
        ...profileExtra,
        uid: newUid,
        email: cleanEmail,
        name,
        role,
        linkedId: newUid,
        createdAt: ts()
      };
      if (role === 'student') {
        userProfile.course = String(profileExtra.course || cleanRecord.course || '').trim();
        userProfile.semester = String(profileExtra.semester || cleanRecord.semester || '').trim();
      } else if (cleanRecord.department) {
        userProfile.department = profileExtra.department || cleanRecord.department;
      }

      const batch = db.batch();
      batch.set(db.collection('users').doc(newUid), userProfile);
      batch.set(db.collection(collection).doc(newUid), cleanRecord);
      batch.set(db.collection('loginIds').doc(key), {
        loginId: key, email: cleanEmail, role, uid: newUid, name, createdAt: ts()
      });
      try {
        await batch.commit();
      } catch (err) {
        if (err && err.code === 'permission-denied') {
          throw new Error('Could not create the account records. Make sure firestore.rules are published.');
        }
        throw new Error(friendlyError(err, 'Could not create the account records.'));
      }

      try { await cred.user.updateProfile({ displayName: name }); } catch (_) {}
      try { await secondaryApp.auth().signOut(); } catch (_) {}
      return { id: newUid, ...userProfile };
    } catch (error) {
      // Roll back the newly created Auth user so the email can be reused.
      if (cred && cred.user) { try { await cred.user.delete(); } catch (_) {} }
      try { await secondaryApp.auth().signOut(); } catch (_) {}
      if (error && (error.code === 'auth/email-already-in-use' || error.code === 'auth/invalid-email' || error.code === 'auth/weak-password')) {
        throw new Error(friendlyError(error, 'Could not create the account.'));
      }
      throw error instanceof Error ? error : new Error(friendlyError(error, 'Could not create the account.'));
    }
  }

  /**
   * Backfill loginIds/{ID} and mirrored profile fields for existing students/faculty.
   * Called after an admin signs in; safe to run repeatedly (only creates/patches what is missing).
   */
  async function backfillLoginIds() {
    const [studentsSnap, facultySnap, usersSnap, loginSnap] = await Promise.all([
      db.collection('students').get(),
      db.collection('faculty').get(),
      db.collection('users').get(),
      db.collection('loginIds').get()
    ]);
    const existing = new Set(loginSnap.docs.map(d => d.id));
    const userByLinked = new Map();
    usersSnap.docs.forEach(d => {
      const u = { id: d.id, ...(d.data() || {}) };
      if (u.linkedId) userByLinked.set(String(u.linkedId), u);
    });

    const ops = [];
    const profilePatches = new Map();
    const addFor = (doc, role, idField, nameField) => {
      const rec = doc.data() || {};
      const u = userByLinked.get(String(doc.id)) || userByLinked.get(String(rec.linkedId || rec.uid || ''));
      if (u && u.role === role) {
        // Keep the auth profile in sync with course/semester/name used by rules and the shell.
        const patch = {};
        if (role === 'student') {
          if (rec.course && u.course !== rec.course) patch.course = rec.course;
          if (rec.semester !== undefined && rec.semester !== null && String(u.semester) !== String(rec.semester)) {
            patch.semester = String(rec.semester);
          }
        }
        if (rec.name && !u.name) patch.name = rec.name;
        if (Object.keys(patch).length) {
          Object.assign(u, patch);
          profilePatches.set(u.id, { ...(profilePatches.get(u.id) || {}), ...patch });
        }
      }
      const key = normalizeLoginId(rec[idField]);
      if (!key || existing.has(key)) return;
      if (!u || u.role !== role) return;
      const email = u.email || rec.email;
      if (!email) return;
      ops.push({
        type: 'set', collection: 'loginIds', id: key,
        data: { loginId: key, email, role, uid: u.id, name: rec[nameField] || u.name || '' }
      });
      existing.add(key);
    };
    studentsSnap.docs.forEach(d => addFor(d, 'student', 'studentId', 'name'));
    facultySnap.docs.forEach(d => addFor(d, 'faculty', 'facultyId', 'name'));
    profilePatches.forEach((patch, id) => {
      ops.push({ type: 'update', collection: 'users', id, data: patch });
    });

    for (let i = 0; i < ops.length; i += 450) {
      const batch = db.batch();
      ops.slice(i, i + 450).forEach(op => {
        const ref = db.collection(op.collection).doc(op.id);
        if (op.type === 'update') batch.update(ref, op.data);
        else batch.set(ref, op.data);
      });
      await batch.commit();
    }
    return ops.length;
  }

  /** Keep mirrored fields on the linked user profile(s) in sync after admin edits. */
  async function syncLinkedProfile(linkedId, fields = {}) {
    if (!linkedId) return 0;
    const clean = {};
    ['name', 'course', 'semester', 'department'].forEach(k => {
      if (fields[k] !== undefined && fields[k] !== '') clean[k] = String(fields[k]);
    });
    if (!Object.keys(clean).length) return 0;
    const snap = await db.collection('users').where('linkedId', '==', linkedId).get();
    if (snap.empty) return 0;
    const batch = db.batch();
    snap.docs.forEach(d => batch.update(d.ref, clean));
    await batch.commit();
    return snap.size;
  }

  /** Mark every users document linked to a student/faculty record as disabled. */
  async function disableLinkedAccount(linkedId) {
    if (!linkedId) return 0;
    const snap = await db.collection('users').where('linkedId', '==', linkedId).get();
    if (snap.empty) return 0;
    const batch = db.batch();
    snap.docs.forEach(d => {
      batch.update(d.ref, { disabled: true, disabledAt: ts() });
    });
    await batch.commit();
    return snap.size;
  }

  /** Logout */
  async function logout() {
    _cachedUser = null;
    try { await auth.signOut(); } catch (_) {}
    window.location.href = getBasePath() + 'index.html';
  }

  /** Auth guard — returns Promise<user|null>. Redirects if not authorized. */
  function guard(allowedRoles = []) {
    return new Promise((resolve) => {
      const unsubscribe = auth.onAuthStateChanged(async (firebaseUser) => {
        unsubscribe();
        if (!firebaseUser) {
          _cachedUser = null;
          window.location.href = getBasePath() + 'index.html';
          resolve(null);
          return;
        }
        const profile = await _getProfile(firebaseUser.uid);
        if (!profile) {
          _cachedUser = null;
          try { await auth.signOut(); } catch (_) {}
          window.location.href = getBasePath() + 'index.html';
          resolve(null);
          return;
        }
        if (profile.disabled === true) {
          _cachedUser = null;
          try { await auth.signOut(); } catch (_) {}
          window.location.href = getBasePath() + 'index.html?disabled=1';
          resolve(null);
          return;
        }
        if (allowedRoles.length && !allowedRoles.includes(profile.role)) {
          _cachedUser = null;
          window.location.href = getBasePath() + 'pages/dashboard.html';
          resolve(null);
          return;
        }
        _cachedUser = profile;
        resolve(profile);
      });
    });
  }

  /** Send password reset email (loginIds lookup for Student/Faculty IDs). */
  async function forgotPassword(idOrEmail, role = 'admin') {
    let email = String(idOrEmail || '').trim();
    if (role !== 'admin') {
      const label = role === 'faculty' ? 'Faculty' : 'Student';
      const key = normalizeLoginId(idOrEmail);
      if (!key) throw new Error(`Enter your ${label} ID`);
      let doc;
      try {
        doc = await db.collection('loginIds').doc(key).get();
      } catch (err) {
        throw new Error(friendlyError(err, 'Could not look up your ID. Please try again.'));
      }
      if (!doc.exists || (doc.data().role && doc.data().role !== role)) {
        throw new Error(`Invalid ${label} ID`);
      }
      email = doc.data().email;
    }
    if (!email) throw new Error('No email found for this account');
    try {
      await auth.sendPasswordResetEmail(email);
    } catch (err) {
      throw new Error(friendlyError(err, 'Could not send reset email.'));
    }
    return true;
  }

  /** Change password for the signed-in email/password account */
  async function changePassword(currentPassword, newPassword) {
    const user = auth.currentUser;
    if (!user) throw new Error('You are not signed in.');
    const hasPassword = (user.providerData || []).some(p => p.providerId === 'password');
    if (!hasPassword) throw new Error('This account uses Google Sign-In. Manage your password with Google.');
    if (!currentPassword) throw new Error('Enter your current password.');
    if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
    if (currentPassword === newPassword) throw new Error('New password must be different from the current password.');
    const credential = firebase.auth.EmailAuthProvider.credential(user.email, currentPassword);
    try {
      await user.reauthenticateWithCredential(credential);
      await user.updatePassword(newPassword);
    } catch (err) {
      throw new Error(friendlyError(err, 'Could not update your password.'));
    }
    return true;
  }

  return {
    currentUser, hasRole, getBasePath, normalizeLoginId, friendlyError,
    loginWithEmail, loginWithId, forgotPassword, loginWithGoogle,
    register, completeGoogleProfile, adminCreateAccount,
    loginIdExists, moveLoginId, backfillLoginIds, syncLinkedProfile, disableLinkedAccount,
    changePassword, logout, guard
  };
})();
