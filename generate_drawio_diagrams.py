import os

DIAGRAMS_DIR = r"c:\Users\jhonkenneth\Desktop\Soft Eng\diagrams"

def xml_safe(text):
    return (text.replace('&', '&amp;')
                .replace('<', '&lt;')
                .replace('>', '&gt;')
                .replace('"', '&quot;')
                .replace('\n', '&#xa;'))

# -------------------------------------------------------------------------
# 1. DFD WITH TRUST BOUNDARIES DRAW.IO
# -------------------------------------------------------------------------
def create_dfd_drawio():
    path = os.path.join(DIAGRAMS_DIR, "Security_DFD_Trust_Boundaries.drawio")
    xml = f"""<mxfile host="app.diagrams.net" modified="2026-09-16T10:00:00.000Z" agent="draw.io" version="24.7.17">
  <diagram name="Security DFD with Trust Boundaries" id="dfd-lcspace-security">
    <mxGraphModel dx="1422" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1500" pageHeight="900" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
        
        <!-- TITLE -->
        <mxCell id="title" value="LCSpace — Data Flow Diagram (DFD) with Architectural Trust Boundaries &amp; STRIDE Vectors" style="text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=16;fontStyle=1;fontColor=#1e3a8a;" vertex="1" parent="1">
          <mxGeometry x="50" y="20" width="1380" height="40" as="geometry" />
        </mxCell>

        <!-- ZONE 0: UNTRUSTED DOMAIN -->
        <mxCell id="zone0" value="ZONE 0: UNTRUSTED DOMAIN (Public Internet)" style="swimlane;whiteSpace=wrap;html=1;fillColor=#eff6ff;strokeColor=#3b82f6;strokeWidth=2;dashed=1;fontColor=#1e40af;fontSize=12;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="50" y="80" width="340" height="660" as="geometry" />
        </mxCell>
        <mxCell id="student_client" value="Student Client&#xa;(React 18 / Vite SPA / Mobile)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#1e3a8a;strokeWidth=2;fontColor=#0f172a;fontSize=11;fontStyle=1;" vertex="1" parent="zone0">
          <mxGeometry x="40" y="80" width="260" height="90" as="geometry" />
        </mxCell>
        <mxCell id="admin_client" value="Admin &amp; Staff Dashboard&#xa;(Web Browser Interface)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#1e3a8a;strokeWidth=2;fontColor=#0f172a;fontSize=11;fontStyle=1;" vertex="1" parent="zone0">
          <mxGeometry x="40" y="270" width="260" height="90" as="geometry" />
        </mxCell>
        <mxCell id="threat_actor" value="External Threat Actor&#xa;(Unauthenticated Web Scraper)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#fee2e2;strokeColor=#ef4444;strokeWidth=2;fontColor=#991b1b;fontSize=11;fontStyle=1;" vertex="1" parent="zone0">
          <mxGeometry x="40" y="470" width="260" height="90" as="geometry" />
        </mxCell>

        <!-- TRUST BOUNDARY 1 (Public API Ingress) -->
        <mxCell id="tb1_line" value="" style="edgeStyle=none;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#dc2626;strokeWidth=3;dashed=1;dashPattern=8 8;" edge="1" parent="1">
          <mxGeometry relative="1" as="geometry">
            <mxPoint x="440" y="80" as="sourcePoint" />
            <mxPoint x="440" y="740" as="targetPoint" />
          </mxGeometry>
        </mxCell>
        <mxCell id="tb1_label" value="TRUST BOUNDARY 1&#xa;(Public API Ingress &amp; TLS 1.3 Termination)" style="edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];fontSize=10;fontStyle=1;fontColor=#dc2626;backgroundColor=#ffffff;" vertex="1" connectable="0" parent="tb1_line">
          <mxGeometry x="-0.85" relative="1" as="geometry">
            <mxPoint as="offset" />
          </mxGeometry>
        </mxCell>

        <!-- ZONE 1: TRUSTED FIREBASE CLOUD -->
        <mxCell id="zone1" value="ZONE 1: GOOGLE CLOUD &amp; FIREBASE BACKEND (Trusted Cloud Infrastructure)" style="swimlane;whiteSpace=wrap;html=1;fillColor=#f0fdf4;strokeColor=#10b981;strokeWidth=2;dashed=1;fontColor=#065f46;fontSize=12;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="490" y="80" width="540" height="660" as="geometry" />
        </mxCell>
        <mxCell id="fb_auth" value="Firebase Authentication&#xa;[Identity Provider: User Identity &amp; JWT Minting]" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#047857;strokeWidth=1.5;fontColor=#064e3b;fontSize=11;fontStyle=1;" vertex="1" parent="zone1">
          <mxGeometry x="40" y="50" width="460" height="60" as="geometry" />
        </mxCell>
        <mxCell id="rules_engine" value="Firestore Security Rules Engine&#xa;(Server-Side Access Control &amp; RBAC Validation)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#fef9c3;strokeColor=#ca8a04;strokeWidth=2;fontColor=#854d0e;fontSize=11;fontStyle=1;" vertex="1" parent="zone1">
          <mxGeometry x="40" y="170" width="460" height="70" as="geometry" />
        </mxCell>
        <mxCell id="firestore_db" value="Cloud Firestore Database (NoSQL Document Store)&#xa;Collections: /users, /bookings, /appeals, /sessions, /student_credentials" style="shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;backgroundOutline=1;size=15;fillColor=#ffffff;strokeColor=#047857;strokeWidth=2;fontColor=#064e3b;fontSize=11;fontStyle=1;" vertex="1" parent="zone1">
          <mxGeometry x="60" y="300" width="420" height="120" as="geometry" />
        </mxCell>
        <mxCell id="cloud_functions" value="Firebase Cloud Functions v2 (Node.js 20 / Cloud Run)&#xa;• getAgoraToken (RTC Token Minting with Master Secret)&#xa;• logSecurityEvent (Audit Logging Pipeline)" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#047857;strokeWidth=1.5;fontColor=#064e3b;fontSize=11;fontStyle=1;" vertex="1" parent="zone1">
          <mxGeometry x="40" y="480" width="460" height="80" as="geometry" />
        </mxCell>
        <mxCell id="secret_mgr" value="GCP Secret Manager (AGORA_APP_CERTIFICATE)" style="shape=rect;whiteSpace=wrap;html=1;fillColor=#dcfce7;strokeColor=#15803d;fontColor=#166534;fontSize=10;fontStyle=1;" vertex="1" parent="zone1">
          <mxGeometry x="110" y="600" width="320" height="40" as="geometry" />
        </mxCell>

        <!-- TRUST BOUNDARY 2 (RTC Cloud Gateway) -->
        <mxCell id="tb2_line" value="" style="edgeStyle=none;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#dc2626;strokeWidth=3;dashed=1;dashPattern=8 8;" edge="1" parent="1">
          <mxGeometry relative="1" as="geometry">
            <mxPoint x="1080" y="80" as="sourcePoint" />
            <mxPoint x="1080" y="740" as="targetPoint" />
          </mxGeometry>
        </mxCell>
        <mxCell id="tb2_label" value="TRUST BOUNDARY 2&#xa;(RTC Gateway &amp; Token Handshake)" style="edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];fontSize=10;fontStyle=1;fontColor=#dc2626;backgroundColor=#ffffff;" vertex="1" connectable="0" parent="tb2_line">
          <mxGeometry x="-0.85" relative="1" as="geometry">
            <mxPoint as="offset" />
          </mxGeometry>
        </mxCell>

        <!-- ZONE 2: THIRD-PARTY RTC -->
        <mxCell id="zone2" value="ZONE 2: REAL-TIME COLLABORATION NETWORK" style="swimlane;whiteSpace=wrap;html=1;fillColor=#faf5ff;strokeColor=#a855f7;strokeWidth=2;dashed=1;fontColor=#6b21a8;fontSize=12;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="1130" y="80" width="310" height="660" as="geometry" />
        </mxCell>
        <mxCell id="agora_core" value="Agora RTC Core Engine&#xa;(Voice &amp; Video Mesh Network)&#xa;&amp; ZegoCloud Whiteboard" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#7e22ce;strokeWidth=2;fontColor=#581c87;fontSize=11;fontStyle=1;" vertex="1" parent="zone2">
          <mxGeometry x="30" y="240" width="250" height="150" as="geometry" />
        </mxCell>

        <!-- DATA FLOW ARROWS -->
        <!-- Student -> Auth -->
        <mxCell id="flow1" value="1. Credentials / Sign-In" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#1e3a8a;strokeWidth=1.5;fontSize=10;fontColor=#1e3a8a;fontStyle=1;" edge="1" source="student_client" target="fb_auth" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Student -> Rules Engine -->
        <mxCell id="flow2" value="2. Bookings, Appeals, Messages (Bearer JWT)" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#1e3a8a;strokeWidth=1.5;fontSize=10;fontColor=#1e3a8a;fontStyle=1;" edge="1" source="student_client" target="rules_engine" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Rules Engine -> Firestore DB -->
        <mxCell id="flow3" value="Validated Queries" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#047857;strokeWidth=1.5;fontSize=10;fontColor=#047857;fontStyle=1;" edge="1" source="rules_engine" target="firestore_db" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Attacker -> Firestore DB (Vulnerability) -->
        <mxCell id="flow_vuln" value="[VULN: RSK-01 / RSK-02] Public Read on /student_credentials &amp; /users" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#dc2626;strokeWidth=2.5;dashed=1;fontSize=10;fontColor=#dc2626;fontStyle=1;" edge="1" source="threat_actor" target="firestore_db" parent="1">
          <mxGeometry relative="1" as="geometry">
            <Array as="points">
              <mxPoint x="360" y="600" />
              <mxPoint x="360" y="440" />
            </Array>
          </mxGeometry>
        </mxCell>

        <!-- Student -> Cloud Functions -->
        <mxCell id="flow4" value="4. getAgoraToken(channelName)" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#0f766e;strokeWidth=1.5;fontSize=10;fontColor=#0f766e;fontStyle=1;" edge="1" source="student_client" target="cloud_functions" parent="1">
          <mxGeometry relative="1" as="geometry">
            <Array as="points">
              <mxPoint x="420" y="210" />
              <mxPoint x="420" y="600" />
            </Array>
          </mxGeometry>
        </mxCell>

        <!-- Cloud Functions -> Agora -->
        <mxCell id="flow5" value="5. Connect RTC with Signed Token" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#7e22ce;strokeWidth=2;fontSize=10;fontColor=#7e22ce;fontStyle=1;" edge="1" source="cloud_functions" target="agora_core" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Secret Manager -> Cloud Functions -->
        <mxCell id="flow6" value="Inject App Secret" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#15803d;strokeWidth=1.5;fontSize=9;fontColor=#15803d;" edge="1" source="secret_mgr" target="cloud_functions" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Admin -> Rules Engine -->
        <mxCell id="flow_admin" value="Manage Users &amp; Appeals" style="edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;strokeColor=#1e3a8a;strokeWidth=1.5;fontSize=10;fontColor=#1e3a8a;fontStyle=1;" edge="1" source="admin_client" target="rules_engine" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"Created: {path}")


# -------------------------------------------------------------------------
# 2. ATTACK TREE DRAW.IO (MATCHING FTA XML CONVENTIONS)
# -------------------------------------------------------------------------
def create_attack_tree_drawio():
    path = os.path.join(DIAGRAMS_DIR, "Security_Attack_Tree.drawio")
    xml = f"""<mxfile host="app.diagrams.net" modified="2026-09-16T10:00:00.000Z" agent="draw.io" version="24.7.17">
  <diagram name="LCSpace Security Threat Attack Tree" id="at-lcspace-security">
    <mxGraphModel dx="1422" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1400" pageHeight="800" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />

        <!-- Title -->
        <mxCell id="title" value="LCSpace — Security Threat Attack Tree &amp; Vulnerability Exploitation Hierarchy" style="text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=15;fontStyle=1;fontColor=#1e3a8a;" vertex="1" parent="1">
          <mxGeometry x="30" y="20" width="1340" height="35" as="geometry" />
        </mxCell>

        <!-- Level 0: Top Event / Root Attack Goal -->
        <mxCell id="TE" value="ROOT GOAL: ILLEGITIMATELY COMPROMISE STUDENT ACCOUNTS &amp; LCSPACE SERVICES&#xa;(Level 0: Total System Security Compromise)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#1e3a8a;strokeColor=#172554;fontColor=#ffffff;fontSize=13;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="380" y="70" width="640" height="60" as="geometry" />
        </mxCell>

        <!-- Top Gate: OR -->
        <mxCell id="G0" value="G0&#xa;OR" style="shape=mxgraph.electrical.logic_gates.or;fillColor=#475569;strokeColor=#334155;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="683" y="150" width="34" height="38" as="geometry" />
        </mxCell>
        <mxCell id="e_TE_G0" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="TE" target="G0" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Level 1 Branch A: Credential Theft -->
        <mxCell id="L1_A" value="Branch A: Direct Credential &amp; PII Theft&#xa;(Level 1: Threat Subsystem)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#0284c7;strokeColor=#0369a1;fontColor=#ffffff;fontSize=11;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="220" y="220" width="320" height="52" as="geometry" />
        </mxCell>
        <mxCell id="e_G0_L1_A" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G0" target="L1_A" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Level 1 Branch B: Authorization Bypass -->
        <mxCell id="L1_B" value="Branch B: Authorization Bypass &amp; Session Hijack&#xa;(Level 1: Threat Subsystem)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#0284c7;strokeColor=#0369a1;fontColor=#ffffff;fontSize=11;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="860" y="220" width="320" height="52" as="geometry" />
        </mxCell>
        <mxCell id="e_G0_L1_B" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G0" target="L1_B" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Gate under Branch A: OR -->
        <mxCell id="G_A" value="G_A&#xa;OR" style="shape=mxgraph.electrical.logic_gates.or;fillColor=#475569;strokeColor=#334155;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="363" y="300" width="34" height="38" as="geometry" />
        </mxCell>
        <mxCell id="e_L1_A_G_A" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L1_A" target="G_A" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Gate under Branch B: OR -->
        <mxCell id="G_B" value="G_B&#xa;OR" style="shape=mxgraph.electrical.logic_gates.or;fillColor=#475569;strokeColor=#334155;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="1003" y="300" width="34" height="38" as="geometry" />
        </mxCell>
        <mxCell id="e_L1_B_G_B" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L1_B" target="G_B" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Level 2 Sub-Branches / Intermediate Events -->
        <mxCell id="L2_A1" value="Public Firestore Rules Exploitation&#xa;(Level 2: Vulnerability Component)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="120" y="370" width="240" height="50" as="geometry" />
        </mxCell>
        <mxCell id="e_G_A_L2_A1" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G_A" target="L2_A1" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <mxCell id="L2_A2" value="Account Recovery Logic Attack&#xa;(Level 2: Vulnerability Component)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="400" y="370" width="240" height="50" as="geometry" />
        </mxCell>
        <mxCell id="e_G_A_L2_A2" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G_A" target="L2_A2" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <mxCell id="L2_B1" value="Client Secrets &amp; Bundling Flaw&#xa;(Level 2: Vulnerability Component)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="760" y="370" width="240" height="50" as="geometry" />
        </mxCell>
        <mxCell id="e_G_B_L2_B1" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G_B" target="L2_B1" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <mxCell id="L2_B2" value="Backend Token Authorization Flaw&#xa;(Level 2: Vulnerability Component)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="1040" y="370" width="240" height="50" as="geometry" />
        </mxCell>
        <mxCell id="e_G_B_L2_B2" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="G_B" target="L2_B2" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Leaf Basic Events (The Vulnerabilities) -->
        <!-- Under L2_A1 -->
        <mxCell id="BE_RSK01" value="[RSK-01] Query /student_credentials&#xa;directly via 'allow read: if true;'&#xa;(Dumps Plaintext Passwords)" style="ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;" vertex="1" parent="1">
          <mxGeometry x="120" y="470" width="240" height="70" as="geometry" />
        </mxCell>
        <mxCell id="e_L2_A1_BE" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L2_A1" target="BE_RSK01" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Under L2_A2 -->
        <mxCell id="BE_RSK02" value="[RSK-02] Harvest PII &amp; Security&#xa;Questions/Answers from /users/{{uid}}&#xa;via public read rule" style="ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;" vertex="1" parent="1">
          <mxGeometry x="400" y="470" width="240" height="70" as="geometry" />
        </mxCell>
        <mxCell id="e_L2_A2_BE" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L2_A2" target="BE_RSK02" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Under L2_B1 -->
        <mxCell id="BE_RSK03" value="[RSK-03] Extract Agora Certificate &amp;&#xa;Zego Secret from dist/assets/*.js&#xa;(Vite VITE_* Prefix Bundled)" style="ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;" vertex="1" parent="1">
          <mxGeometry x="760" y="470" width="240" height="70" as="geometry" />
        </mxCell>
        <mxCell id="e_L2_B1_BE" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L2_B1" target="BE_RSK03" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Under L2_B2 -->
        <mxCell id="BE_RSK04" value="[RSK-04] Exploit BOLA in getAgoraToken&#xa;to mint publisher tokens for unowned&#xa;private Cyberspace rooms" style="ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;" vertex="1" parent="1">
          <mxGeometry x="1040" y="470" width="240" height="70" as="geometry" />
        </mxCell>
        <mxCell id="e_L2_B2_BE" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;" edge="1" source="L2_B2" target="BE_RSK04" parent="1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>

        <!-- Legend Box -->
        <mxCell id="leg_box" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#f8fafc;strokeColor=#cbd5e1;" vertex="1" parent="1">
          <mxGeometry x="30" y="580" width="1340" height="75" as="geometry" />
        </mxCell>
        <mxCell id="leg_title" value="SECURITY ATTACK TREE &amp; FTA NOTATION LEGEND" style="text;html=1;strokeColor=none;fillColor=none;align=left;fontSize=11;fontStyle=1;fontColor=#1e293b;" vertex="1" parent="1">
          <mxGeometry x="50" y="586" width="340" height="20" as="geometry" />
        </mxCell>
        <mxCell id="leg_l0" value="Top Attack Goal" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#1e3a8a;strokeColor=#172554;fontColor=#ffffff;fontSize=11;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="50" y="612" width="150" height="28" as="geometry" />
        </mxCell>
        <mxCell id="leg_l1" value="Attack Subsystem" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#0284c7;strokeColor=#0369a1;fontColor=#ffffff;fontSize=11;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="220" y="612" width="150" height="28" as="geometry" />
        </mxCell>
        <mxCell id="leg_l2" value="Attack Vector" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="390" y="612" width="150" height="28" as="geometry" />
        </mxCell>
        <mxCell id="leg_gate_or" value="OR" style="shape=mxgraph.electrical.logic_gates.or;fillColor=#475569;strokeColor=#334155;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="560" y="608" width="28" height="34" as="geometry" />
        </mxCell>
        <mxCell id="leg_l3" value="Basic Vulnerability Leaf [RSK-XX]" style="ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;" vertex="1" parent="1">
          <mxGeometry x="610" y="612" width="220" height="28" as="geometry" />
        </mxCell>
        <mxCell id="leg_desc" value="* Boolean OR Gates indicate any individual vulnerability leaf allows completion of parent attack path." style="text;html=1;strokeColor=none;fillColor=none;align=left;fontSize=10;fontStyle=2;fontColor=#64748b;" vertex="1" parent="1">
          <mxGeometry x="850" y="616" width="500" height="20" as="geometry" />
        </mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"Created: {path}")


# -------------------------------------------------------------------------
# 3. RISK MATRIX DRAW.IO
# -------------------------------------------------------------------------
def create_risk_matrix_drawio():
    path = os.path.join(DIAGRAMS_DIR, "Security_Risk_Matrix.drawio")
    
    # 5x5 cells geometry
    # cols: Negligible(1), Minor(2), Moderate(3), Major(4), Catastrophic(5)
    # rows: Almost Certain(5), Likely(4), Possible(3), Unlikely(2), Rare(1)
    
    col_x = [220, 390, 560, 730, 900]
    row_y = [140, 230, 320, 410, 500]
    
    cells_xml = []
    
    matrix = [
        # row 0 (L=5)
        [("5 (Low)", "#fef08a", "#854d0e"), ("10 (Med)", "#fed7aa", "#9a3412"), ("15 (High)", "#fca5a5", "#991b1b"), ("20 (Critical)&#xa;RSK-02 [PII Leak]", "#ef4444", "#ffffff"), ("25 (Extreme)&#xa;RSK-01 [Password Leak]", "#b91c1c", "#ffffff")],
        # row 1 (L=4)
        [("4 (Low)", "#bbf7d0", "#166534"), ("8 (Med)", "#fef08a", "#854d0e"), ("12 (High)", "#fed7aa", "#9a3412"), ("16 (Critical)&#xa;RSK-04 [BOLA RTC]", "#ef4444", "#ffffff"), ("20 (Critical)&#xa;RSK-03 [Master Secret]", "#ef4444", "#ffffff")],
        # row 2 (L=3)
        [("3 (Low)", "#bbf7d0", "#166534"), ("6 (Low)", "#bbf7d0", "#166534"), ("9 (Med)&#xa;RSK-05 [Race]&#xa;RSK-06 [DoS Log]", "#fef08a", "#854d0e"), ("12 (High)", "#fed7aa", "#9a3412"), ("15 (High)", "#fca5a5", "#991b1b")],
        # row 3 (L=2)
        [("2 (Low)", "#bbf7d0", "#166534"), ("4 (Low)", "#bbf7d0", "#166534"), ("6 (Low)", "#bbf7d0", "#166534"), ("8 (Med)", "#fef08a", "#854d0e"), ("10 (Med)", "#fed7aa", "#9a3412")],
        # row 4 (L=1)
        [("1 (Low)", "#bbf7d0", "#166534"), ("2 (Low)", "#bbf7d0", "#166534"), ("3 (Low)", "#bbf7d0", "#166534"), ("4 (Low)", "#bbf7d0", "#166534"), ("5 (Low)", "#fef08a", "#854d0e")],
    ]
    
    for r in range(5):
        for c in range(5):
            val, bg, fg = matrix[r][c]
            cid = f"cell_{r}_{c}"
            cells_xml.append(f"""<mxCell id="{cid}" value="{val}" style="rounded=1;whiteSpace=wrap;html=1;fillColor={bg};strokeColor=#94a3b8;strokeWidth=1.5;fontColor={fg};fontSize=10;fontStyle=1;align=center;" vertex="1" parent="1">
          <mxGeometry x="{col_x[c]}" y="{row_y[r]}" width="160" height="80" as="geometry" />
        </mxCell>""")

    cells_str = "\n        ".join(cells_xml)
    
    xml = f"""<mxfile host="app.diagrams.net" modified="2026-09-16T10:00:00.000Z" agent="draw.io" version="24.7.17">
  <diagram name="5x5 Quantitative Risk Matrix" id="rm-lcspace-security">
    <mxGraphModel dx="1422" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1200" pageHeight="800" math="0" shadow="0">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />

        <!-- Title -->
        <mxCell id="title" value="LCSpace — 5×5 Quantitative &amp; Qualitative Risk Scoring Matrix" style="text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=16;fontStyle=1;fontColor=#1e3a8a;" vertex="1" parent="1">
          <mxGeometry x="50" y="20" width="1050" height="35" as="geometry" />
        </mxCell>

        <!-- Axis Labels -->
        <mxCell id="lbl_impact" value="IMPACT (SEVERITY) — SCALE 1 TO 5" style="text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;fontSize=12;fontStyle=1;fontColor=#0f172a;" vertex="1" parent="1">
          <mxGeometry x="220" y="65" width="840" height="25" as="geometry" />
        </mxCell>

        <mxCell id="lbl_likelihood" value="LIKELIHOOD (PROBABILITY) — SCALE 1 TO 5" style="text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;fontSize=12;fontStyle=1;fontColor=#0f172a;rotation=-90;" vertex="1" parent="1">
          <mxGeometry x="-100" y="320" width="350" height="25" as="geometry" />
        </mxCell>

        <!-- Column Headers (Impact) -->
        <mxCell id="col1" value="1 - Negligible" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="220" y="95" width="160" height="35" as="geometry" /></mxCell>
        <mxCell id="col2" value="2 - Minor" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="390" y="95" width="160" height="35" as="geometry" /></mxCell>
        <mxCell id="col3" value="3 - Moderate" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="560" y="95" width="160" height="35" as="geometry" /></mxCell>
        <mxCell id="col4" value="4 - Major" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="730" y="95" width="160" height="35" as="geometry" /></mxCell>
        <mxCell id="col5" value="5 - Catastrophic" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="900" y="95" width="160" height="35" as="geometry" /></mxCell>

        <!-- Row Headers (Likelihood) -->
        <mxCell id="row1" value="5 - Almost Certain" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;align=right;" vertex="1" parent="1"><mxGeometry x="60" y="140" width="150" height="80" as="geometry" /></mxCell>
        <mxCell id="row2" value="4 - Likely" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;align=right;" vertex="1" parent="1"><mxGeometry x="60" y="230" width="150" height="80" as="geometry" /></mxCell>
        <mxCell id="row3" value="3 - Possible" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;align=right;" vertex="1" parent="1"><mxGeometry x="60" y="320" width="150" height="80" as="geometry" /></mxCell>
        <mxCell id="row4" value="2 - Unlikely" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;align=right;" vertex="1" parent="1"><mxGeometry x="60" y="410" width="150" height="80" as="geometry" /></mxCell>
        <mxCell id="row5" value="1 - Rare" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f1f5f9;strokeColor=#cbd5e1;fontColor=#334155;fontSize=11;fontStyle=1;align=right;" vertex="1" parent="1"><mxGeometry x="60" y="500" width="150" height="80" as="geometry" /></mxCell>

        <!-- Matrix Cells -->
        {cells_str}

        <!-- Legend -->
        <mxCell id="leg_bg" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#f8fafc;strokeColor=#cbd5e1;" vertex="1" parent="1">
          <mxGeometry x="60" y="605" width="1000" height="60" as="geometry" />
        </mxCell>
        <mxCell id="leg_l" value="Low Risk (1-6)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#bbf7d0;strokeColor=#166534;fontColor=#166534;fontSize=10;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="90" y="620" width="140" height="30" as="geometry" /></mxCell>
        <mxCell id="leg_m" value="Medium Risk (8-10)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#fef08a;strokeColor=#854d0e;fontColor=#854d0e;fontSize=10;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="260" y="620" width="140" height="30" as="geometry" /></mxCell>
        <mxCell id="leg_h" value="High Risk (12-15)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#fed7aa;strokeColor=#9a3412;fontColor=#9a3412;fontSize=10;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="430" y="620" width="140" height="30" as="geometry" /></mxCell>
        <mxCell id="leg_c" value="Critical Risk (16-20)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#ef4444;strokeColor=#b91c1c;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="600" y="620" width="140" height="30" as="geometry" /></mxCell>
        <mxCell id="leg_e" value="Extreme Risk (25)" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#b91c1c;strokeColor=#7f1d1d;fontColor=#ffffff;fontSize=10;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="770" y="620" width="140" height="30" as="geometry" /></mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"Created: {path}")

if __name__ == "__main__":
    create_dfd_drawio()
    create_attack_tree_drawio()
    create_risk_matrix_drawio()
