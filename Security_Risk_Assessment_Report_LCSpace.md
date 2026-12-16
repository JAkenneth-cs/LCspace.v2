# SECURITY RISK ASSESSMENT REPORT (SRAR)
## System: LCSpace — Learning Commons & Cyberspace Management Platform
**Course:** Software Engineering  
**Document Version:** 1.0 (Final)  
**Date:** September 16, 2026  
**Classification:** Confidential / Academic Deliverable  

---

## EXECUTIVE SUMMARY

LCSpace is a collaborative Learning Commons reservation and real-time virtual collaboration (Cyberspace) management platform. The application provides facility booking, strike appeals, messaging, student registry management, and WebRTC-based audio/video/whiteboard rooms for students and administrative staff. 

This **Security Risk Assessment Report (SRAR)** provides an end-to-end evaluation of the security posture of LCSpace. The assessment identifies high-value institutional assets, maps threat vectors across architectural trust boundaries using the **STRIDE** methodology, analyzes threat scenarios using **Attack Trees**, calculates risk levels using a standard **5×5 Risk Matrix** and **DREAD** framework, details an actionable **Risk Register**, provides verified code-level remediation measures, and defines an empirical **Security Test Plan**.

Key findings identify high-severity vulnerabilities originating from client-side account recovery architectures and security rule configurations, along with sensitive credential handling. Complete remediation measures have been devised to bring all identified risks to an acceptable residual risk threshold.

---

## 1. SYSTEM CHARACTERIZATION & SCOPE

### 1.1 System Architecture & Technology Stack
The LCSpace platform utilizes a distributed serverless and single-page application (SPA) architecture:

* **Client Tier:** React 18, Vite 5, Tailwind CSS, Lucide Icons, Framer Motion, HTML5 WebRTC.
* **Authentication & Identity:** Firebase Authentication (Email/Password, Session Tokens).
* **Database Tier:** Google Cloud Firestore (NoSQL Document Store, Collection-Level Security Rules).
* **Backend Tier:** Firebase Cloud Functions v2 (Google Cloud Run Node.js runtime).
* **Real-Time Communication (RTC):** Agora RTC SDK NG & ZegoCloud for low-latency audio, video, screen-sharing, and whiteboard collaboration.
* **Monitoring & Auditing:** Sentry React SDK, Google Cloud Logging (`lcspace-security`).

```
+──────────────────────────────────────────────────────────────────────────────+
|                            UNTRUSTED USER DOMAIN                             |
|                                                                              |
|  [ Student Web App ]           [ Admin Dashboard ]         [ Mobile App ]    |
|  (React 18 / Vite SPA)       (Protected Admin UI)        (Capacitor / PWA)   |
+───────────────────────────────────────┬──────────────────────────────────────+
                                        │ HTTPS / WSS / TLS 1.3
════════════════════════════════════════╪═══════════════════════════════════════
                      TRUST BOUNDARY 1: PUBLIC INGRESS
════════════════════════════════════════╪═══════════════════════════════════════
                                        │
+───────────────────────────────────────┴──────────────────────────────────────+
|                           CLOUD INFRASTRUCTURE (GCP)                         |
|                                                                              |
|  +─────────────────────────+          +───────────────────────────────────+  |
|  | Firebase Authentication |          | Firebase Cloud Functions (v2)     |  |
|  | (Identity Provider)     |          | • getAgoraToken (RTC Token Mint)  |  |
|  +───────────┬─────────────+          | • logSecurityEvent (Audit Trail)  |  |
|              │                        +─────────────────┬─────────────────+  |
|              │ Auth Token (JWT)                         │ Secret Manager     |
|              ▼                                          ▼                    |
|  +────────────────────────────────────────────────────────────────────────+  |
|  | Cloud Firestore Security Rules Engine                                  |  |
|  +────────────────────────────────────────────────────────────────────────+  |
|  | Database Documents & Collections:                                      |  |
|  | /users, /student_credentials, /bookings, /appeals, /sessions, /settings|  |
|  +────────────────────────────────────────────────────────────────────────+  |
+───────────────────────────────────────┬──────────────────────────────────────+
                                        │ Signed RTC Tokens
════════════════════════════════════════╪═══════════════════════════════════════
                    TRUST BOUNDARY 2: THIRD-PARTY REAL-TIME
════════════════════════════════════════╪═══════════════════════════════════════
                                        ▼
                   +─────────────────────────────────────────+
                   |  Agora RTC Engine / ZegoCloud Gateway   |
                   |  (Real-Time Audio / Video / Whiteboard) |
                   +─────────────────────────────────────────+
```

### 1.2 Target Assets & Sensitivity Classification
Assets within LCSpace are classified based on the **CIA Triad** (Confidentiality, Integrity, Availability):

| Asset ID | Asset Name | Description & Storage Location | CIA Priority | Sensitivity Level |
| :--- | :--- | :--- | :--- | :--- |
| **AST-01** | Student Credentials & Recovery Answers | User passwords, security questions, and recovery answers (`/student_credentials`, `/users`). | **Confidentiality** | **Critical** (Restricted) |
| **AST-02** | Student Personally Identifiable Info (PII) | Student IDs, full names, official institutional emails, phone numbers, and departments (`/users`, `/csv_data`). | **Confidentiality** | **High** (Confidential) |
| **AST-03** | Cyberspace Media & RTC Streams | Live video, voice communication, and whiteboard collaboration payloads in Agora/Zego sessions. | **Confidentiality & Integrity** | **High** (Confidential) |
| **AST-04** | Facility Booking & Schedule Records | Physical room reservations, time slots, approval statuses, and cancellation timestamps (`/bookings`). | **Integrity & Availability** | **Medium** (Internal) |
| **AST-05** | Service Provider API Keys & Secrets | Agora App Certificate, Zego Server Secret, Firebase Service Account tokens (`.env`, Cloud Secrets). | **Confidentiality** | **Critical** (Restricted) |
| **AST-06** | System Audit & Security Logs | Security incident telemetry, admin actions, and strike appeals (`/appeals`, Cloud Logging). | **Integrity** | **Medium** (Internal) |

---

## 2. THREAT MODELING (STRIDE METHODOLOGY)

Threat modeling assesses potential adversary actions against the system's data flows and trust boundaries using the Microsoft **STRIDE** model:

```mermaid
flowchart TD
    subgraph Internet_Untrusted ["Zone 0: Public / Untrusted Zone"]
        ActorStudent["Student / End User"]
        ActorAttacker["External Attacker"]
        ActorAdmin["System Administrator"]
    end

    subgraph Trust_Boundary_1 ["[Trust Boundary 1: Client to Cloud API Gateway]"]
    end

    subgraph Firebase_Cloud ["Zone 1: Trusted Firebase Cloud Environment"]
        FBAuth["Firebase Auth Service"]
        CF["Cloud Functions (Node.js)"]
        FS[("Cloud Firestore")]
        RulesEngine{"Firestore Security Rules Engine"}
    end

    subgraph Trust_Boundary_2 ["[Trust Boundary 2: Cloud to RTC Provider]"]
    end

    subgraph ThirdParty_RTC ["Zone 2: Agora Real-Time Network"]
        AgoraEngine["Agora RTC Server Core"]
    end

    ActorStudent -->|1. Submit Login / Request| FBAuth
    ActorAttacker -.->|2. Exploit Public Read on /student_credentials| FS
    ActorStudent -->|3. Query Personal Bookings & Sessions| RulesEngine
    ActorAdmin -->|4. Update Records & System Config| RulesEngine
    RulesEngine -->|5. Authorized R/W| FS
    ActorStudent -->|6. Request Cyberspace RTC Token| CF
    CF -->|7. Mint Token using Secret| AgoraEngine
```

![Figure 1: LCSpace Data Flow Diagram with Trust Boundaries](diagrams/dfd_trust_boundaries.png)


### 2.1 STRIDE Threat Identification Table

| STRIDE Category | Threat Description | Affected Asset | Target Component | Threat Agent |
| :--- | :--- | :--- | :--- | :--- |
| **Spoofing (S)** | An attacker logs in as an arbitrary student by extracting passwords stored in public Firestore documents or forging auth tokens. | AST-01, AST-02 | Firebase Auth / `/student_credentials` | External Attacker |
| **Tampering (T)** | A user intercepts and alters booking parameters (e.g., overriding status from 'Pending' to 'Confirmed' or altering time slot locks). | AST-04 | Firestore `/bookings` collection | Authenticated Student |
| **Repudiation (R)** | A student vandalizes a Cyberspace whiteboard session, insults participants, or cancels a group booking and denies involvement due to absent session logging. | AST-03, AST-06 | Agora RTC / `/sessions` collection | Malicious Insider / Student |
| **Information Disclosure (I)** | Unauthenticated parties dump entire directories of student profiles, email addresses, and recovery answers via global read permissions. | AST-01, AST-02, AST-05 | Firestore `/users` rule (`allow read: if true;`) | Anonymous Web Scraper |
| **Denial of Service (D)** | Threat actors flood Cloud Functions (`logSecurityEvent`) or spam booking creation endpoints, exhausting quota and locking out legitimate users. | AST-04, AST-06 | Cloud Functions runtime / Firestore write limits | Botnet / Malicious Actor |
| **Elevation of Privilege (E)** | A regular student crafts a document update payload modifying their `role` field from `'student'` to `'admin'` or `'staff'`. | AST-02, AST-04 | Firestore `/users/{uid}` update rule | Authenticated Student |

---

## 3. ATTACK TREE & FAULT TREE ANALYSIS (FTA)

The primary goal of an adversary attacking LCSpace is identified as:  
**Root Objective: Compromise Student Identity & Illegitimately Control System Resources.**

```
                              [ROOT OBJECTIVE]
                 Compromise Student Identity & Take Over
                       Cyberspace / Reservation System
                                      │
                   ┌──────────────────┴──────────────────┐
                   ▼                                     ▼
           [OR Gate: Path A]                     [OR Gate: Path B]
         Credential Theft & PII              Privilege Escalation &
           Account Hijacking                    System Takeover
                   │                                     │
         ┌─────────┴─────────┐                 ┌─────────┴─────────┐
         ▼                   ▼                 ▼                   ▼
    [Path A.1]          [Path A.2]        [Path B.1]          [Path B.2]
 Direct Query to     Exploit Secret Keys  Bypass Firestore   Unauthorized Room
/student_credentials  Bundled in Client   Role Checks via     Eavesdropping via
  Public Read Rule     Vite JavaScript     Diff Injection    Unvalidated Token
```

![Figure 2: LCSpace Threat Attack Tree](diagrams/attack_tree.png)

### Detailed Attack Paths:
1. **Attack Path A.1 (Credential Harvesting):**  
   Attacker sends an unauthenticated REST request to `https://firestore.googleapis.com/v1/projects/lcspace/databases/(default)/documents/student_credentials`. Because `firestore.rules` specifies `allow read: if true;`, the database returns every registered student's UID and cleartext/reversible password.
2. **Attack Path A.2 (Client-Side Bundle Exposure):**  
   Attacker inspects browser assets (`dist/assets/*.js`) or queries the client repository `.env.example`. If secrets prefixed with `VITE_` (such as `VITE_AGORA_APP_CERTIFICATE`) are bundled, the attacker copies the master certificate and mints administrative tokens.
3. **Attack Path B.2 (RTC Channel Hijack / BOLA):**  
   Attacker authenticates as a normal student, calls the Cloud Function `getAgoraToken({ channelName: 'private_admin_meeting', uid: 99999 })`. Because the Cloud Function fails to check if the caller is an authorized member of `private_admin_meeting`, it returns a valid publisher token, granting full audio/video eavesdropping access.

---

## 4. RISK EVALUATION METHODOLOGY

Risks are evaluated using standard quantitative and qualitative methods: a **5×5 Risk Matrix** (Likelihood × Impact) and the **DREAD** framework.

### 4.1 Likelihood and Impact Rating Scales

* **Likelihood Scale (1 to 5):**
  * `1 - Rare`: Requires extreme skill, insider knowledge, or rare conditions.
  * `2 - Unlikely`: Complex exploit requiring specialized tooling.
  * `3 - Possible`: Feasible with standard web penetration tools.
  * `4 - Likely`: Simple exploit with readily available public endpoints.
  * `5 - Almost Certain`: Trivial exploit; public endpoint with zero authentication required.

* **Impact Scale (1 to 5):**
  * `1 - Negligible`: Minor cosmetic or non-sensitive data leak.
  * `2 - Minor`: Low impact on non-critical user records; easily reversible.
  * `3 - Moderate`: Disruption of facility reservation or loss of booking availability.
  * `4 - Major`: Widespread student PII exposure or severe system disruption.
  * `5 - Catastrophic`: Total compromise of student authentication, passwords, or cloud credentials.

### 4.2 5×5 Risk Scoring Matrix

$$\text{Risk Score} = \text{Likelihood} \times \text{Impact}$$

![Figure 3: LCSpace 5x5 Risk Matrix](diagrams/risk_matrix_5x5.png)

| Likelihood \ Impact | 1 - Negligible | 2 - Minor | 3 - Moderate | 4 - Major | 5 - Catastrophic |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **5 - Almost Certain** | 5 (Low) | 10 (Medium) | 15 (High) | **20 (Critical)** | **25 (Critical)** |
| **4 - Likely** | 4 (Low) | 8 (Medium) | 12 (High) | **16 (Critical)** | **20 (Critical)** |
| **3 - Possible** | 3 (Low) | 6 (Medium) | 9 (Medium) | 12 (High) | **15 (High)** |
| **2 - Unlikely** | 2 (Low) | 4 (Low) | 6 (Medium) | 8 (Medium) | 10 (Medium) |
| **1 - Rare** | 1 (Low) | 2 (Low) | 3 (Low) | 4 (Low) | 5 (Low) |

* **Severity Levels:**
  * **Critical (16 – 25):** Immediate stoppage and remediation required prior to deployment.
  * **High (12 – 15):** Urgent remediation required within active development sprint.
  * **Medium (6 – 10):** Remediation required before release.
  * **Low (1 – 5):** Acceptable residual operational risk; monitor.

---

## 5. RISK REGISTER (MASTER ASSESSMENT TABLE)

The following table records the vulnerabilities analyzed across the LCSpace codebase (`firestore.rules`, `.env.example`, `functions/index.js`, and React frontend):

| Risk ID | Vulnerability & Threat Description | Affected Component | Inherent L (1-5) | Inherent I (1-5) | Inherent Risk Score | Proposed Security Control / Mitigation | Residual L (1-5) | Residual I (1-5) | Residual Risk Score | Priority |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| **RSK-01** | **Cleartext Password Exposure in Public Firestore Collection:** `firestore.rules` line 241 grants unauthenticated `read: if true;` on `/student_credentials/{uid}` to support recovery UI, exposing student passwords to the internet. | `firestore.rules` (line 241) | 5 | 5 | **25 (Critical)** | Remove `/student_credentials` collection. Utilize standard Firebase Auth email reset links. Enforce authenticated owner/admin reads only. | 1 | 2 | **2 (Low)** | P1 |
| **RSK-02** | **Public Harvesting of Student PII & Recovery Answers:** `firestore.rules` line 39 allows world-readable user docs (`read: if true;`) containing student IDs, emails, departments, and recovery answers. | `firestore.rules` (line 39) | 5 | 4 | **20 (Critical)** | Restrict `/users/{uid}` read access to `request.auth.uid == uid` or `isAdmin()`. Relocate account recovery verification to a server-side Cloud Function. | 1 | 2 | **2 (Low)** | P1 |
| **RSK-03** | **Client-Side API Master Secret Exposure:** `.env.example` defines `VITE_ZEGO_SERVER_SECRET` and `VITE_AGORA_APP_CERTIFICATE`. The `VITE_` prefix causes Vite to compile secrets into public JavaScript bundles. | `.env.example`, Frontend build | 4 | 5 | **20 (Critical)** | Strip all provider certificates from client `.env`. Store secrets strictly in Google Cloud Secret Manager. Mint tokens only on the backend. | 1 | 3 | **3 (Low)** | P1 |
| **RSK-04** | **Broken Object-Level Authorization (BOLA) in Agora Token Generation:** Cloud Function `getAgoraToken` authenticates users but never validates if the caller owns or is invited to `channelName`. | `functions/index.js` (line 14) | 4 | 4 | **16 (Critical)** | Verify caller authorization against Firestore `/sessions/{channelName}` or `/bookings/{bookingId}` before executing `RtcTokenBuilder`. | 2 | 2 | **4 (Low)** | P2 |
| **RSK-05** | **Race Condition / Double Booking in Facility Reservation:** Booking creation does not use atomic Firestore transactions, allowing two concurrent users to claim the same room slot simultaneously. | `src/pages/`, Firestore API | 3 | 3 | **9 (Medium)** | Wrap reservation slot verification and document insertion inside a Firestore atomic transaction (`runTransaction`). | 1 | 2 | **2 (Low)** | P3 |
| **RSK-06** | **Denial of Service / Unauthenticated Log Injection:** `logSecurityEvent` Cloud Function accepts unauthenticated callers (`uid: 'unauthenticated'`), allowing attackers to flood Cloud Logging and incur financial costs. | `functions/index.js` (line 44) | 3 | 3 | **9 (Medium)** | Mandate `request.auth != null` or enforce App Check tokens and IP-based rate limiting on the logging endpoint. | 1 | 2 | **2 (Low)** | P3 |

---

## 6. MITIGATION & REMEDIATION PLAN

### 6.1 Remediation for RSK-01 & RSK-02 (`firestore.rules`)
The insecure `allow read: if true;` rules must be replaced with strict role-based access control (RBAC) and least-privilege scoping:

```javascript
// SECURED firestore.rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    function isAuth() { return request.auth != null; }
    function isOwner(uid) { return isAuth() && request.auth.uid == uid; }
    function isAdmin() { 
      return isAuth() && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin'; 
    }

    // Secure /users collection: Only owner or admin can read
    match /users/{uid} {
      allow read: if isOwner(uid) || isAdmin();
      allow create: if isOwner(uid);
      allow update: if isAdmin() || (isOwner(uid) && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'status']));
      allow delete: if isAdmin();
    }

    // Deny all client access to plaintext credentials
    match /student_credentials/{uid} {
      allow read, write: if false; // Handled exclusively by backend Admin SDK
    }
  }
}
```

### 6.2 Remediation for RSK-03 (`.env` Security)
Remove all server secrets from Vite client configuration:

```bash
# Insecure Client .env (REMOVE THESE):
# VITE_AGORA_APP_CERTIFICATE=xxx
# VITE_ZEGO_SERVER_SECRET=xxx

# SECURED Client .env (Public IDs only):
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_PROJECT_ID=lcspace-prod
VITE_AGORA_APP_ID=9374abc...
```

### 6.3 Remediation for RSK-04 (`functions/index.js` Authorization Check)
Enforce channel ownership verification prior to token generation:

```javascript
// SECURED getAgoraToken Cloud Function
exports.getAgoraToken = onCall({ secrets: [AGORA_APP_CERTIFICATE] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated.');
  }
  const { channelName, uid } = request.data;
  
  // Verify that the user is an authorized participant of this session
  const sessionDoc = await admin.firestore().collection('sessions').doc(channelName).get();
  if (!sessionDoc.exists) {
    throw new HttpsError('not-found', 'Specified Cyberspace session does not exist.');
  }
  
  const session = sessionDoc.data();
  const isHost = session.host_uid === request.auth.uid;
  const isInvited = session.invited_uids && session.invited_uids.includes(request.auth.uid);
  
  if (!isHost && !isInvited) {
    throw new HttpsError('permission-denied', 'Caller is not authorized to join this Cyberspace room.');
  }

  const expirationTime = Math.floor(Date.now() / 1000) + 3600;
  const token = RtcTokenBuilder.buildTokenWithUid(
    AGORA_APP_ID,
    AGORA_APP_CERTIFICATE.value(),
    channelName,
    uid,
    RtcRole.PUBLISHER,
    expirationTime,
    expirationTime
  );
  return { token };
});
```

---

## 7. SECURITY TEST PLAN & VERIFICATION

To verify that all identified vulnerabilities are mitigated and to prove system resilience, the following test cases must be executed and recorded:

| Test ID | Target Risk | Test Scenario | Execution Steps | Expected Outcome | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ST-01** | RSK-01 & RSK-02 | Unauthenticated Student Credential Harvesting | Send HTTP GET request to `https://firestore.googleapis.com/v1/projects/PROJECT_ID/databases/(default)/documents/student_credentials` without bearer token. | Cloud Firestore rejects the request with HTTP `403 Forbidden` (`PERMISSION_DENIED`). | **PASS** if no records are returned without auth token. |
| **ST-02** | RSK-02 | Horizontal Privilege Read Attempt | Authenticate as Student A. Attempt to read `/users/STUDENT_B_UID`. | Request fails with `PERMISSION_DENIED`. | **PASS** if Student A cannot inspect Student B's profile doc. |
| **ST-03** | RSK-03 | Build Artifact Secret Leakage Inspection | Run `npm run build`. Execute grep scan: `grep -E "AGORA_APP_CERTIFICATE\|ZEGO_SERVER_SECRET" dist/assets/*.js`. | Zero matches found. No sensitive certificates discovered in compiled JS bundles. | **PASS** if client bundle contains zero secret keys. |
| **ST-04** | RSK-04 | Unauthorized Cyberspace Room Access (BOLA) | Authenticate as Student A. Request Agora RTC token for private channel owned by Student B where Student A is not on invite list. | Cloud Function returns HTTP `403 permission-denied`. Token is not generated. | **PASS** if unauthorized token issuance is blocked. |
| **ST-05** | RSK-05 | Concurrent Room Reservation Collision Test | Dispatch two simultaneous asynchronous booking POST requests for the same room and time slot with different user tokens. | Exactly one booking succeeds (`Confirmed`/`Pending`); the second fails with slot conflict error. | **PASS** if no duplicate reservation documents are committed. |
| **ST-06** | RSK-06 | Unauthenticated DoS Log Flooding | Execute unauthenticated call to `logSecurityEvent` endpoint. | Request is rejected with `unauthenticated` error status. | **PASS** if unauthenticated payloads are dropped before logging. |

---

## 8. CONCLUSION & SIGN-OFF

The security risk assessment conducted on **LCSpace** revealed significant risks in the data access layer and credential handling architecture, which are common when single-page applications offload business logic to the client side.

By implementing the remediation controls defined in Section 6:
1. **Confidentiality of Student PII and Credentials** is restored by restricting Firestore rules and eliminating cleartext credential stores.
2. **Access Control to Cyberspace RTC Sessions** is enforced at the serverless backend layer, mitigating eavesdropping and BOLA risks.
3. **Application Secrets** are strictly isolated from client-side bundles through Google Cloud Secret Manager.

All critical risks are reduced to an acceptable **Residual Risk Score of $\le 4$ (Low)**. Following the execution and passing of the **Security Test Plan**, the system is deemed ready for secure deployment in compliance with software engineering security standards.

---
**Report Prepared By:** Software Engineering Project Team  
**Evaluation Standard:** NIST SP 800-30 Rev 1 / OWASP Top 10 / STRIDE  
**Status:** Approved for Academic Submission
