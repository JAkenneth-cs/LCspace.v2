import os
import math

OUT_DIR = r'c:\Users\jhonkenneth\Desktop\Soft Eng\diagrams'
os.makedirs(OUT_DIR, exist_ok=True)

def xml_safe(text):
    return (text.replace('&', '&amp;')
                .replace('<', '&lt;')
                .replace('>', '&gt;')
                .replace('"', '&quot;')
                .replace('\n', '&#xa;'))

STYLE_L0_TE = "rounded=0;whiteSpace=wrap;html=1;fillColor=#1e3a8a;strokeColor=#172554;fontColor=#ffffff;fontSize=13;fontStyle=1;align=center;"
STYLE_L1_IE = "rounded=0;whiteSpace=wrap;html=1;fillColor=#0284c7;strokeColor=#0369a1;fontColor=#ffffff;fontSize=11;fontStyle=1;align=center;"
STYLE_L2_IE = "rounded=0;whiteSpace=wrap;html=1;fillColor=#059669;strokeColor=#047857;fontColor=#ffffff;fontSize=10;fontStyle=1;align=center;"
STYLE_L3_BE = "ellipse;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#c2410c;fontColor=#ffffff;fontSize=9;align=center;"

STYLE_GATE_OR = "shape=mxgraph.electrical.logic_gates.or;fillColor=#475569;strokeColor=#334155;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;"
STYLE_GATE_AND = "shape=mxgraph.electrical.logic_gates.and;fillColor=#0f766e;strokeColor=#115e59;fontColor=#ffffff;fontSize=9;fontStyle=1;align=center;"
STYLE_EDGE = "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#475569;strokeWidth=1.5;"

def generate_4level_fta(filename, title, top_event_title, l1_branches):
    BE_WIDTH = 150
    BE_HEIGHT = 58
    BE_GAP_X = 14
    
    L2_IE_WIDTH = 170
    L2_IE_HEIGHT = 50
    
    L1_IE_WIDTH = 220
    L1_IE_HEIGHT = 52
    
    TE_WIDTH = 340
    TE_HEIGHT = 58
    
    GATE_WIDTH = 34
    GATE_HEIGHT = 38
    
    L2_GAP = 20
    L1_GAP = 40
    
    l1_widths = []
    l1_l2_layout = []
    
    for l1 in l1_branches:
        l2_widths = []
        for l2 in l1["sub_branches"]:
            n_be = len(l2["basic_events"])
            w = max(L2_IE_WIDTH, n_be * BE_WIDTH + (n_be - 1) * BE_GAP_X)
            l2_widths.append(w)
        total_l1_w = max(L1_IE_WIDTH, sum(l2_widths) + (len(l2_widths) - 1) * L2_GAP)
        l1_widths.append(total_l1_w)
        l1_l2_layout.append(l2_widths)
        
    total_diagram_width = sum(l1_widths) + (len(l1_widths) - 1) * L1_GAP
    canvas_w = max(1200, total_diagram_width + 120)
    
    Y_TITLE = 20
    Y_L0 = 70
    Y_G1 = Y_L0 + TE_HEIGHT + 20
    
    Y_L1 = Y_G1 + GATE_HEIGHT + 30
    Y_G2 = Y_L1 + L1_IE_HEIGHT + 20
    
    Y_L2 = Y_G2 + GATE_HEIGHT + 30
    Y_G3 = Y_L2 + L2_IE_HEIGHT + 20
    
    Y_L3_BE = Y_G3 + GATE_HEIGHT + 30
    
    center_x = canvas_w / 2
    start_x = (canvas_w - total_diagram_width) / 2
    
    cells = []
    cells.append('<mxCell id="0" />')
    cells.append('<mxCell id="1" parent="0" />')
    
    # Title
    cells.append(
        f'<mxCell id="title" value="{xml_safe(title)}" '
        f'style="text;html=1;strokeColor=none;fillColor=none;align=center;'
        f'verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=15;fontStyle=1;fontColor=#1e3a8a;" '
        f'vertex="1" parent="1">'
        f'<mxGeometry x="30" y="{Y_TITLE}" width="{canvas_w-60}" height="35" as="geometry" /></mxCell>'
    )
    
    # Level 0 Top Event
    te_x = center_x - TE_WIDTH / 2
    cells.append(
        f'<mxCell id="TE" value="{xml_safe(top_event_title)}" '
        f'style="{STYLE_L0_TE}" '
        f'vertex="1" parent="1">'
        f'<mxGeometry x="{te_x:.1f}" y="{Y_L0}" width="{TE_WIDTH}" height="{TE_HEIGHT}" as="geometry" /></mxCell>'
    )
    
    # G1 Gate
    g1_x = center_x - GATE_WIDTH / 2
    cells.append(
        f'<mxCell id="G1" value="G1&#xa;OR" '
        f'style="{STYLE_GATE_OR}" '
        f'vertex="1" parent="1">'
        f'<mxGeometry x="{g1_x:.1f}" y="{Y_G1}" width="{GATE_WIDTH}" height="{GATE_HEIGHT}" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="e_TE_G1" style="{STYLE_EDGE}" edge="1" source="TE" target="G1" parent="1">'
        f'<mxGeometry relative="1" as="geometry" /></mxCell>'
    )
    
    gate_counter = 2
    l1_current_x = start_x
    max_be_bottom = Y_L3_BE + BE_HEIGHT
    
    for l1_idx, l1 in enumerate(l1_branches):
        l1_w = l1_widths[l1_idx]
        l1_cx = l1_current_x + l1_w / 2
        l1_id = f"L1_{l1_idx+1}"
        g_l1_id = f"G_{gate_counter}"
        gate_counter += 1
        
        # Level 1 Intermediate Event
        l1_box_x = l1_cx - L1_IE_WIDTH / 2
        cells.append(
            f'<mxCell id="{l1_id}" value="{xml_safe(l1["name"])}" '
            f'style="{STYLE_L1_IE}" '
            f'vertex="1" parent="1">'
            f'<mxGeometry x="{l1_box_x:.1f}" y="{Y_L1}" width="{L1_IE_WIDTH}" height="{L1_IE_HEIGHT}" as="geometry" /></mxCell>'
        )
        cells.append(
            f'<mxCell id="e_G1_{l1_id}" style="{STYLE_EDGE}" edge="1" source="G1" target="{l1_id}" parent="1">'
            f'<mxGeometry relative="1" as="geometry" /></mxCell>'
        )
        
        # Gate under Level 1
        g_l1_type = l1.get("gate", "OR")
        g_l1_style = STYLE_GATE_OR if g_l1_type == "OR" else STYLE_GATE_AND
        g_l1_x = l1_cx - GATE_WIDTH / 2
        cells.append(
            f'<mxCell id="{g_l1_id}" value="{g_l1_id}&#xa;{g_l1_type}" '
            f'style="{g_l1_style}" '
            f'vertex="1" parent="1">'
            f'<mxGeometry x="{g_l1_x:.1f}" y="{Y_G2}" width="{GATE_WIDTH}" height="{GATE_HEIGHT}" as="geometry" /></mxCell>'
        )
        cells.append(
            f'<mxCell id="e_{l1_id}_{g_l1_id}" style="{STYLE_EDGE}" edge="1" source="{l1_id}" target="{g_l1_id}" parent="1">'
            f'<mxGeometry relative="1" as="geometry" /></mxCell>'
        )
        
        # Level 2 Sub-Branches under this Level 1
        l2_widths = l1_l2_layout[l1_idx]
        total_l2_w = sum(l2_widths) + (len(l2_widths) - 1) * L2_GAP
        l2_start_x = l1_cx - total_l2_w / 2
        l2_curr_x = l2_start_x
        
        for l2_idx, l2 in enumerate(l1["sub_branches"]):
            l2_w = l2_widths[l2_idx]
            l2_cx = l2_curr_x + l2_w / 2
            l2_id = f"L2_{l1_idx+1}_{l2_idx+1}"
            g_l2_id = f"G_{gate_counter}"
            gate_counter += 1
            
            # Level 2 Intermediate Event
            l2_box_x = l2_cx - L2_IE_WIDTH / 2
            cells.append(
                f'<mxCell id="{l2_id}" value="{xml_safe(l2["name"])}" '
                f'style="{STYLE_L2_IE}" '
                f'vertex="1" parent="1">'
                f'<mxGeometry x="{l2_box_x:.1f}" y="{Y_L2}" width="{L2_IE_WIDTH}" height="{L2_IE_HEIGHT}" as="geometry" /></mxCell>'
            )
            cells.append(
                f'<mxCell id="e_{g_l1_id}_{l2_id}" style="{STYLE_EDGE}" edge="1" source="{g_l1_id}" target="{l2_id}" parent="1">'
                f'<mxGeometry relative="1" as="geometry" /></mxCell>'
            )
            
            # Gate under Level 2
            g_l2_type = l2.get("gate", "OR")
            g_l2_style = STYLE_GATE_OR if g_l2_type == "OR" else STYLE_GATE_AND
            g_l2_x = l2_cx - GATE_WIDTH / 2
            cells.append(
                f'<mxCell id="{g_l2_id}" value="{g_l2_id}&#xa;{g_l2_type}" '
                f'style="{g_l2_style}" '
                f'vertex="1" parent="1">'
                f'<mxGeometry x="{g_l2_x:.1f}" y="{Y_G3}" width="{GATE_WIDTH}" height="{GATE_HEIGHT}" as="geometry" /></mxCell>'
            )
            cells.append(
                f'<mxCell id="e_{l2_id}_{g_l2_id}" style="{STYLE_EDGE}" edge="1" source="{l2_id}" target="{g_l2_id}" parent="1">'
                f'<mxGeometry relative="1" as="geometry" /></mxCell>'
            )
            
            # Level 3 Basic Events
            n_be = len(l2["basic_events"])
            be_total_w = n_be * BE_WIDTH + (n_be - 1) * BE_GAP_X
            be_start_x = l2_cx - be_total_w / 2
            
            for be_idx, be_text in enumerate(l2["basic_events"]):
                be_id = f"BE_{l1_idx+1}_{l2_idx+1}_{be_idx+1}"
                be_x = be_start_x + be_idx * (BE_WIDTH + BE_GAP_X)
                cells.append(
                    f'<mxCell id="{be_id}" value="{xml_safe(be_text)}" '
                    f'style="{STYLE_L3_BE}" '
                    f'vertex="1" parent="1">'
                    f'<mxGeometry x="{be_x:.1f}" y="{Y_L3_BE}" width="{BE_WIDTH}" height="{BE_HEIGHT}" as="geometry" /></mxCell>'
                )
                cells.append(
                    f'<mxCell id="e_{g_l2_id}_{be_id}" style="{STYLE_EDGE}" edge="1" source="{g_l2_id}" target="{be_id}" parent="1">'
                    f'<mxGeometry relative="1" as="geometry" /></mxCell>'
                )
            
            l2_curr_x += l2_w + L2_GAP
            
        l1_current_x += l1_w + L1_GAP
        
    # Legend at bottom
    leg_y = max_be_bottom + 50
    cells.append(
        f'<mxCell id="leg_box" value="" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#f8fafc;strokeColor=#cbd5e1;" vertex="1" parent="1">'
        f'<mxGeometry x="30" y="{leg_y}" width="{canvas_w-60}" height="75" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_title" value="4-LEVEL FAULT TREE ANALYSIS (FTA) LEGEND" style="text;html=1;strokeColor=none;fillColor=none;align=left;fontSize=11;fontStyle=1;fontColor=#1e293b;" vertex="1" parent="1">'
        f'<mxGeometry x="50" y="{leg_y+6}" width="340" height="20" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_l0" value="Level 0: Top Event" style="{STYLE_L0_TE}" vertex="1" parent="1">'
        f'<mxGeometry x="50" y="{leg_y+30}" width="135" height="28" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_l1" value="Level 1: Subsystem Event" style="{STYLE_L1_IE}" vertex="1" parent="1">'
        f'<mxGeometry x="195" y="{leg_y+30}" width="155" height="28" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_l2" value="Level 2: Component Event" style="{STYLE_L2_IE}" vertex="1" parent="1">'
        f'<mxGeometry x="360" y="{leg_y+30}" width="155" height="28" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_gate_or" value="OR" style="{STYLE_GATE_OR}" vertex="1" parent="1">'
        f'<mxGeometry x="525" y="{leg_y+26}" width="28" height="34" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_gate_and" value="AND" style="{STYLE_GATE_AND}" vertex="1" parent="1">'
        f'<mxGeometry x="560" y="{leg_y+26}" width="28" height="34" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_l3" value="Level 3: Basic Event (Root Cause)" style="{STYLE_L3_BE}" vertex="1" parent="1">'
        f'<mxGeometry x="600" y="{leg_y+30}" width="185" height="28" as="geometry" /></mxCell>'
    )
    cells.append(
        f'<mxCell id="leg_desc" value="* Logic Gates represent standard Boolean fault propagation (OR = any fault triggers; AND = coincident faults required)." style="text;html=1;strokeColor=none;fillColor=none;align=left;fontSize=10;fontStyle=2;fontColor=#64748b;" vertex="1" parent="1">'
        f'<mxGeometry x="795" y="{leg_y+34}" width="380" height="20" as="geometry" /></mxCell>'
    )

    canvas_h = leg_y + 100
    
    cells_xml = "\n        ".join(cells)
    xml = (
        f'<mxfile host="app.diagrams.net" modified="2026-08-25T10:00:00.000Z" agent="draw.io" version="24.7.17">\n'
        f'  <diagram name="{xml_safe(title[:50])}" id="fta4-{filename.replace(".", "_")}">\n'
        f'    <mxGraphModel dx="1422" dy="762" grid="1" gridSize="10" guides="1" tooltips="1" '
        f'connect="1" arrows="1" fold="1" page="1" pageScale="1" '
        f'pageWidth="{math.ceil(canvas_w)}" pageHeight="{math.ceil(canvas_h)}" math="0" shadow="0">\n'
        f'      <root>\n'
        f'        {cells_xml}\n'
        f'      </root>\n'
        f'    </mxGraphModel>\n'
        f'  </diagram>\n'
        f'</mxfile>\n'
    )
    
    path = os.path.join(OUT_DIR, filename)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(xml)
    print(f"Generated 4-Level FTA: {filename}")

# ══════════════════════════════════════════════════════════════════════════════
# STUDENT SYSTEM 4-LEVEL FAULT TREES (S01 - S12) WITH AND/OR GATES
# ══════════════════════════════════════════════════════════════════════════════

print("=== Generating 4-Level Student Fault Tree Diagrams (with AND/OR gates) ===")

# S01: Authentication
generate_4level_fta(
    "S01_Authentication_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Authentication System",
    "STUDENT AUTHENTICATION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Login Subsystem Failure\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Identity Verification Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Student ID not found in\nusers collection registry",
                        "Firebase Auth password\nhash check fails"
                    ]
                },
                {
                    "name": "Rate Limit Lockout Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Rapid repeated failed login\nattempts exceed threshold",
                        "Rate limit cooldown timer\nremains active (>0 sec)"
                    ]
                }
            ]
        },
        {
            "name": "Registration & Recovery Subsystem\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Registration Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Student ID not in csv_data\nofficial master list",
                        "Email duplicate conflict\n(auth/email-already-in-use)",
                        "Password complexity regex\nvalidation failure"
                    ]
                },
                {
                    "name": "Security Recovery Validation\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Valid recovery email supplied\nby user in password reset",
                        "Security question answer\nSHA-256 hash check fails"
                    ]
                }
            ]
        }
    ]
)

# S02: Dashboard Overview
generate_4level_fta(
    "S02_Dashboard_Overview_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Dashboard Module",
    "STUDENT DASHBOARD MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "User Context & Real-Time Sync\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Session State Loss\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Client WebSocket disconnects\nfrom Firebase server",
                        "Local user memory cache null\ncausing unmount crash"
                    ]
                },
                {
                    "name": "Profile Snapshot Stream Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Firestore onSnapshot(users/{uid})\nlistener permission denied",
                        "User profile document corrupt\nor missing essential fields"
                    ]
                }
            ]
        },
        {
            "name": "Dashboard Widgets Data Ingestion\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Announcements Display Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "announcements collection\nread permission denied",
                        "Announcements array parsing\nruntime exception"
                    ]
                },
                {
                    "name": "Room Capacity Metrics Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "allBookings query returns null\nor network timeout",
                        "Active slot aggregation logic\ndivision-by-zero or crash"
                    ]
                }
            ]
        }
    ]
)

# S03: Facility Reservation
generate_4level_fta(
    "S03_Facility_Reservation_FTA.drawio",
    "4-Level Fault Tree Analysis: Facility Reservation Process",
    "FACILITY RESERVATION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Reservation Validation & Policy\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Temporal Rule Violation\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Selected reservation date\nis in the past (< today)",
                        "Selected time slot has already\nconcluded for current day"
                    ]
                },
                {
                    "name": "Student Booking Restriction\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Student already has an active\nconfirmed reservation today",
                        "System 1-booking-per-day\npolicy enforcement active"
                    ]
                }
            ]
        },
        {
            "name": "Slot Allocation & Persistence\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Concurrency Conflict Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Student A submits slot booking\nat timestamp T",
                        "Student B submits exact same\nroom & slot at timestamp T"
                    ]
                },
                {
                    "name": "Firestore Dispatch Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Purpose text fails sanitation\nor below min character limit",
                        "setDoc bookings write denied\nby security rules",
                        "Booking submission rate limit\nexceeded (checkRateLimit)"
                    ]
                }
            ]
        }
    ]
)

# S04: My Reservations
generate_4level_fta(
    "S04_My_Reservations_FTA.drawio",
    "4-Level Fault Tree Analysis: My Reservations Management Module",
    "MY RESERVATIONS MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Reservation Retrieval & State\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Query & Index Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "bookings query where student_id\nequals UID permission denied",
                        "Composite index missing for\nstudent reservations query"
                    ]
                },
                {
                    "name": "Data Stream Sync Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "onSnapshot listener connection\ndisrupted by client offline",
                        "Booking list state update\nrace condition in React"
                    ]
                }
            ]
        },
        {
            "name": "Cancellation & Receipt Execution\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Cancellation Policy Hard-Lock\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Booking in non-terminal state\n(Confirmed or Pending)",
                        "Elapsed time since booking\ncreation exceeds 15 minutes"
                    ]
                },
                {
                    "name": "Receipt & Write Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='Cancelled'\nwrite permission denied",
                        "Receipt modal rendering crash\ndue to missing timestamp field"
                    ]
                }
            ]
        }
    ]
)

# S05: Booking Calendar
generate_4level_fta(
    "S05_Booking_Calendar_FTA.drawio",
    "4-Level Fault Tree Analysis: Booking Calendar View",
    "BOOKING CALENDAR MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Calendar Feed Ingestion\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Firestore Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "allBookings collection read\npermission denied",
                        "Firestore query times out\ndue to high network latency"
                    ]
                },
                {
                    "name": "Date Boundary Filter Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Monthly range boundaries omit\nedge-of-month reservations",
                        "Timezone parsing discrepancy\nbetween client & server"
                    ]
                }
            ]
        },
        {
            "name": "Calendar Rendering Engine\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Grid Mapping Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Date string format parsing error\n(invalid Date object)",
                        "Month change state reset drops\nalready-rendered cell data"
                    ]
                },
                {
                    "name": "Status Indicator Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Status colour-code lookup fails\non unexpected status value",
                        "Room legend badge rendering\nexception in calendar cell"
                    ]
                }
            ]
        }
    ]
)

# S06: Mail Inbox
generate_4level_fta(
    "S06_Mail_Inbox_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Mail & Communication Module",
    "STUDENT MAIL SYSTEM FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Incoming Mail & Synchronization\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Mailbox Stream Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "admin_messages onSnapshot\nreal-time listener fails",
                        "Security rules block read\non direct/broadcast messages"
                    ]
                },
                {
                    "name": "Unread Count Calculation Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "New incoming message doc\narrives in Firestore stream",
                        "Client unread badge state\ncounter fails to increment"
                    ]
                }
            ]
        },
        {
            "name": "Message Reply & Read State\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Reply Transmission Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Student reply addDoc write\npermission denied",
                        "Empty subject or message body\nfails form validation"
                    ]
                },
                {
                    "name": "Read-Receipt Update Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc(read=true) fails\nupon opening message",
                        "serverTimestamp generation\nfails in offline mode"
                    ]
                }
            ]
        }
    ]
)

# S07: Help Support
generate_4level_fta(
    "S07_Help_Support_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Help & Support Ticketing",
    "STUDENT HELP TICKETING FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Ticket Creation & Validation\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Form Input Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Subject field empty or below\nminimum character limit",
                        "Message description empty or\nbelow minimum length"
                    ]
                },
                {
                    "name": "Ticket Ingestion & Write\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Valid support form payload\nsubmitted by student",
                        "help_tickets collection addDoc\npermission denied by rules"
                    ]
                }
            ]
        },
        {
            "name": "Ticket Dispatch & Status Tracking\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "User Profile Metadata Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Student name/student_id null\non ticket attachment",
                        "Student UID missing from auth\nsession context"
                    ]
                },
                {
                    "name": "Status Notification Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Ticket resolved notification\nfails to reach student",
                        "Student ticket history query\nfails to update in UI"
                    ]
                }
            ]
        }
    ]
)

# S08: Guide Rules
generate_4level_fta(
    "S08_Guide_Rules_FTA.drawio",
    "4-Level Fault Tree Analysis: Guide & Rules Documentation Module",
    "GUIDE & RULES MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Documentation Component Rendering\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "React Component Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "GuideRules component unhandled\nruntime rendering exception",
                        "Icon bundle (lucide-react)\nbuild artifact missing"
                    ]
                },
                {
                    "name": "Theme Context Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Dark/light theme provider\ncontext initialization error",
                        "Local theme preference\ncorrupted in localStorage"
                    ]
                }
            ]
        },
        {
            "name": "Static Asset & Font Delivery\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Network Asset Delivery Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Google Fonts (Inter) blocked\nby CSP or firewall rules",
                        "Static CSS stylesheet failed\nto load from CDN/server"
                    ]
                },
                {
                    "name": "Device Layout Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Mobile viewport styling\noverflow clipping content",
                        "Browser compatibility failure\non legacy rendering engine"
                    ]
                }
            ]
        }
    ]
)

# S09: Account Settings
generate_4level_fta(
    "S09_Account_Settings_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Account Settings Module",
    "STUDENT ACCOUNT SETTINGS FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Profile & Photo Management\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Photo Change Cooldown Block\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Student initiates profile\nphoto upload attempt",
                        "photo_updated_at timestamp is\nwithin active 90-day cooldown"
                    ]
                },
                {
                    "name": "Preferred Name Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Name contains profane/banned\nwords (BAD_WORDS filter)",
                        "Empty name string submitted\non save request"
                    ]
                }
            ]
        },
        {
            "name": "Security & Database Persistence\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Recovery Credentials Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Recovery email format invalid\nor missing required fields",
                        "Web Crypto SHA-256 hash\ngeneration fails (no HTTPS)"
                    ]
                },
                {
                    "name": "Firestore Profile Write Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc(users/{uid}) write\npermission denied by rules",
                        "Offline mode causes unsaved\nprofile modifications"
                    ]
                }
            ]
        }
    ]
)

# S10: Cyberspace Access
generate_4level_fta(
    "S10_Cyberspace_Access_FTA.drawio",
    "4-Level Fault Tree Analysis: Cyberspace Access Terminal",
    "CYBERSPACE ACCESS FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Booking State Verification\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Reservation Presence Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "No confirmed reservation\nfound for current date",
                        "Booking status is not in\nConfirmed / Checked-In state"
                    ]
                },
                {
                    "name": "Schedule Validity Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Reservation time slot window\nhas already expired",
                        "Early access attempt before\nscheduled start time"
                    ]
                }
            ]
        },
        {
            "name": "Cryptographic Token Verification\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Token Verification Mismatch\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Valid cyberspace booking\nrecord exists in Firestore",
                        "Code input hash does not match\nstored cyberspace_token_hash"
                    ]
                },
                {
                    "name": "Crypto API Execution Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Browser Web Crypto API\nunavailable in insecure context",
                        "Admin desk has not yet issued\naccess code for booking"
                    ]
                }
            ]
        }
    ]
)

# S11: Strike Appeal
generate_4level_fta(
    "S11_Strike_Appeal_FTA.drawio",
    "4-Level Fault Tree Analysis: Strike Appeal Submission",
    "STRIKE APPEAL SUBMISSION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Appeal Eligibility & State\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Strike Status Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Student strike count is zero\n(No violation to appeal)",
                        "Account suspended permanently\nbeyond appeal scope"
                    ]
                },
                {
                    "name": "Duplicate Appeal Lockout\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Student has active strike\nviolations on record",
                        "Existing strike appeal document\nalready in 'pending' status"
                    ]
                }
            ]
        },
        {
            "name": "Appeal Form & Persistence\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Form Input Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Appeal explanation empty or\nbelow minimum length",
                        "Student metadata missing\non submission payload"
                    ]
                },
                {
                    "name": "Firestore Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "appeals collection addDoc\nwrite permission denied",
                        "Network drop interrupts\nappeal dispatch"
                    ]
                }
            ]
        }
    ]
)

# S12: Notification Bell
generate_4level_fta(
    "S12_Notification_Bell_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Notification System",
    "STUDENT NOTIFICATION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Real-Time Notification Stream\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Firestore Stream Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "notifications collection onSnapshot\nlistener error",
                        "Security rules deny read on\nnotifications by student UID"
                    ]
                },
                {
                    "name": "Notification Dispatch Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Admin action skipped notification\ncreation in trigger flow",
                        "Student UID filter mismatch\non incoming notifications"
                    ]
                }
            ]
        },
        {
            "name": "Notification Interaction & State\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Dismissal Write Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc(dismissed: true)\nwrite permission denied",
                        "Network disconnect prevents\nacknowledgement write"
                    ]
                },
                {
                    "name": "Badge Sync Mismatch\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Unread notification dismissed\nin client user interface",
                        "Local state badge counter\nfails to decrement in React"
                    ]
                }
            ]
        }
    ]
)

# ══════════════════════════════════════════════════════════════════════════════
# ADMIN SYSTEM 4-LEVEL FAULT TREES (A01 - A12) WITH AND/OR GATES
# ══════════════════════════════════════════════════════════════════════════════

print("\n=== Generating 4-Level Admin Fault Tree Diagrams (with AND/OR gates) ===")

# A01: Admin Login
generate_4level_fta(
    "A01_Admin_Login_FTA.drawio",
    "4-Level Fault Tree Analysis: Administrator Login System",
    "ADMIN LOGIN SYSTEM FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Credential & Token Validation\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Credential Check Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Admin email/password invalid\n(auth/wrong-password)",
                        "Admin role verification fails\n(role != 'admin')"
                    ]
                },
                {
                    "name": "Token Verification Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Valid admin session credentials\nsubmitted by user",
                        "admin_token_hash verification\nfails against secure doc"
                    ]
                }
            ]
        },
        {
            "name": "Session Storage & Network\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Session Management Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "sessionStorage disabled or\ncleared in browser",
                        "admin_user object serialization\nruntime error"
                    ]
                },
                {
                    "name": "Network & Lockout Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Firebase Auth service\nunreachable / network timeout",
                        "Brute-force lockout triggered\n(auth/too-many-requests)"
                    ]
                }
            ]
        }
    ]
)

# A02: Command Center
generate_4level_fta(
    "A02_Command_Center_FTA.drawio",
    "4-Level Fault Tree Analysis: Admin Command Center (Booking Operations)",
    "COMMAND CENTER OPERATIONS FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Status Transitions & Confirmation\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Approval & Token Persistence Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Admin triggers booking approval\nstatus mutation",
                        "cyberspace_tokens setDoc fails\nto store generated token"
                    ]
                },
                {
                    "name": "Attendance Processing Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='Checked-In'\nwrite permission denied",
                        "No-Show updateDoc fails or\nstrike increment denied"
                    ]
                }
            ]
        },
        {
            "name": "Live Feed & Student Notification\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Bookings Feed Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "bookings collection onSnapshot\nreal-time listener fails",
                        "Date range / status filter index\nmissing or corrupted"
                    ]
                },
                {
                    "name": "Notification Dispatch Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Notification addDoc to student\ndenied by security rules",
                        "Student UID missing on status\nchange notification payload"
                    ]
                }
            ]
        }
    ]
)

# A03: Pending Approvals
generate_4level_fta(
    "A03_Pending_Approvals_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Account Approvals Module",
    "STUDENT APPROVALS MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Pending Records Ingestion\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Query & Listener Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "users query status=='pending'\nread permission denied",
                        "onSnapshot stream disconnected\ndue to network loss"
                    ]
                },
                {
                    "name": "Student Verification Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Institutional student ID\nnot verified in csv_data",
                        "Student document missing\nessential profile metadata"
                    ]
                }
            ]
        },
        {
            "name": "Approval / Rejection Decision\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Status Mutation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='ACTIVE'\nwrite permission denied",
                        "updateDoc status='rejected'\nwrite permission denied"
                    ]
                },
                {
                    "name": "Notification Dispatch Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Admin commits account approval\nwrite to Firestore",
                        "Approval notification addDoc\nfails to reach student"
                    ]
                }
            ]
        }
    ]
)

# A04: Appeals Management
generate_4level_fta(
    "A04_Appeals_Management_FTA.drawio",
    "4-Level Fault Tree Analysis: Strike Appeals Management",
    "APPEALS MANAGEMENT FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Appeals Feed & Verification\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Feed Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "appeals collection onSnapshot\nreal-time listener fails",
                        "Security rules deny admin read\non appeals collection"
                    ]
                },
                {
                    "name": "Student Profile Lookup Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Appeal doc missing student_id\nor user UID reference",
                        "Target student document not\nfound in users collection"
                    ]
                }
            ]
        },
        {
            "name": "Appeals Resolution & Strikes Reset\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Appeals Decision & Strike Reset\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "updateDoc status='approved'\nwrites to appeals document",
                        "users/{uid} strike count reset\nupdateDoc(strikes=0) fails"
                    ]
                },
                {
                    "name": "Rejection Mutation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='rejected'\nwrite permission denied",
                        "Notification to student after\nappeal decision denied"
                    ]
                }
            ]
        }
    ]
)

# A05: Student Registry
generate_4level_fta(
    "A05_Student_Registry_FTA.drawio",
    "4-Level Fault Tree Analysis: Student Registry Management",
    "STUDENT REGISTRY FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Student Records Query & Search\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Database Query Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "users collection getDocs read\npermission denied",
                        "Composite index missing for\ndepartment filter query"
                    ]
                },
                {
                    "name": "Search & Pagination Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Client-side name search query\nexecution error",
                        "Pagination state reset loses\nalready loaded records"
                    ]
                }
            ]
        },
        {
            "name": "Account Status & Password Control\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Status Modification Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='SUSPENDED'\nor 'ACTIVE' write denied",
                        "deleteDoc on users/{uid}\npermission denied",
                        "Strike count +/- updateDoc\nwrite permission denied"
                    ]
                },
                {
                    "name": "Credential Reset Sync Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Admin triggers force password\nreset for student",
                        "student_credentials password\nwrite permission denied"
                    ]
                }
            ]
        }
    ]
)

# A06: Analytics Dashboard
generate_4level_fta(
    "A06_Analytics_Dashboard_FTA.drawio",
    "4-Level Fault Tree Analysis: Admin Analytics & Reporting Engine",
    "ADMIN ANALYTICS ENGINE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Booking Trends & Cyberspace KPIs\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Booking Aggregation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "bookings collection getDocs\nread permission denied",
                        "Time-series trend fails on\nnull or malformed booking_date"
                    ]
                },
                {
                    "name": "Cyberspace Metrics Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Cyberspace adoption % calculation\ndivision-by-zero on 0 bookings",
                        "Room popularity aggregation\nfails on missing room_name"
                    ]
                }
            ]
        },
        {
            "name": "Student Demographics & Engagement\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Demographics Query Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Departmental distribution\nquery execution error",
                        "Active vs Suspended account\nstatus metric query error"
                    ]
                },
                {
                    "name": "Engagement Rates Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "No-Show / Check-in rate\ncomputation null pointer",
                        "Date range filter bounds\nexclude valid session data"
                    ]
                }
            ]
        }
    ]
)

# A07: Admin Mail
generate_4level_fta(
    "A07_Admin_Mail_FTA.drawio",
    "4-Level Fault Tree Analysis: Admin Mail & Broadcast System",
    "ADMIN MAIL SYSTEM FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Message Ingestion & Mailbox Feed\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Mailbox Listener Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "admin_messages onSnapshot\nreal-time listener fails",
                        "Security rules block read\non admin message mailbox"
                    ]
                },
                {
                    "name": "Message Management Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "deleteDoc on admin message\nwrite permission denied",
                        "Incoming student reply read\nstatus updateDoc fails"
                    ]
                }
            ]
        },
        {
            "name": "Message Composition & Dispatch\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Recipient Resolution Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Specific student dropdown\nsearch query returns empty",
                        "Recipient student document\nmissing UID or name field"
                    ]
                },
                {
                    "name": "Broadcast Dispatch Fault\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Broadcast type 'all' selected\nwith non-empty message",
                        "admin_messages addDoc fails\non recipient_id='all' write"
                    ]
                }
            ]
        }
    ]
)

# A08: Help Tickets
generate_4level_fta(
    "A08_Help_Tickets_FTA.drawio",
    "4-Level Fault Tree Analysis: Support Ticket Resolution System",
    "SUPPORT TICKET RESOLUTION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Ticket Feed Ingestion & Filtering\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Feed Listener Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "help_tickets onSnapshot\nreal-time listener error",
                        "Security rules deny read\non help_tickets collection"
                    ]
                },
                {
                    "name": "Status Filter Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Open vs Resolved filter\nmismatches ticket status",
                        "Ticket list state update\nrace condition in React"
                    ]
                }
            ]
        },
        {
            "name": "Ticket Resolution & Deletion\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Resolution Action Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "updateDoc status='Resolved'\nwrite permission denied",
                        "Resolved status timestamp\ngeneration fails offline"
                    ]
                },
                {
                    "name": "Ticket Purge Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "deleteDoc on help_tickets/{id}\npermission denied",
                        "Confirmation modal callback\nexception on delete"
                    ]
                }
            ]
        }
    ]
)

# A09: Cyberspace Access Mgmt
generate_4level_fta(
    "A09_Cyberspace_Access_Mgmt_FTA.drawio",
    "4-Level Fault Tree Analysis: Cyberspace Daily Access Code Manager",
    "CYBERSPACE CODE MANAGER FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Daily Token Feed & State Sync\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Token Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "cyberspace_tokens onSnapshot\nlistener for todayStr denied",
                        "Date formatting timezone\nmismatch (client vs server date)"
                    ]
                },
                {
                    "name": "Live Booking Validation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "getDoc on target booking fails\nduring token list ingestion",
                        "deleteDoc on stale/cancelled\ntoken write permission denied"
                    ]
                }
            ]
        },
        {
            "name": "Token Regeneration & Crypto Sync\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Dual-Document Token Sync\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "setDoc cyberspace_tokens succeeds\nwith new access code",
                        "bookings updateDoc cyberspace_token_hash\nwrites fail (Hash desync)"
                    ]
                },
                {
                    "name": "Crypto Hash Generation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "SHA-256 hash generation\nfails during token refresh",
                        "Random 6-character code\ngenerator collision / fault"
                    ]
                }
            ]
        }
    ]
)

# A10: Announcements
generate_4level_fta(
    "A10_Announcements_FTA.drawio",
    "4-Level Fault Tree Analysis: Announcements Management Module",
    "ANNOUNCEMENTS MODULE FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Announcement Publishing & Validation\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Form Validation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Announcement title or message\nfails form validation",
                        "Admin author metadata missing\non payload attachment"
                    ]
                },
                {
                    "name": "Firestore Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "announcements collection addDoc\nwrite permission denied",
                        "serverTimestamp generation\nfails due to network drop"
                    ]
                }
            ]
        },
        {
            "name": "Feed Ingestion & Announcement Removal\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Feed Listener Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "announcements onSnapshot\nreal-time listener fails",
                        "Security rules block read\non announcements stream"
                    ]
                },
                {
                    "name": "Announcement Deletion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "deleteDoc on announcements/{id}\nwrite permission denied",
                        "Confirmation dialog handler\nthrows uncaught exception"
                    ]
                }
            ]
        }
    ]
)

# A11: Rooms Management
generate_4level_fta(
    "A11_Rooms_Management_FTA.drawio",
    "4-Level Fault Tree Analysis: Facility & Room Configuration",
    "ROOM CONFIGURATION FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Room Creation & Configuration\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Room Setup Validation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Room name or capacity\nfield fails validation",
                        "Duplicate room name passes\n(uniqueness check absent)"
                    ]
                },
                {
                    "name": "Room Database Ingestion Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "rooms collection addDoc\nwrite permission denied",
                        "Room updateDoc details write\npermission denied"
                    ]
                }
            ]
        },
        {
            "name": "Room Deletion & Referential Integrity\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Orphaned Reference Conflict\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Admin initiates deleteDoc\non room document",
                        "Active reservations exist linked\nto the targeted room ID"
                    ]
                },
                {
                    "name": "Database Purge Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "deleteDoc on rooms/{id}\npermission denied",
                        "Cascade cleanup of room tokens\nfails silently"
                    ]
                }
            ]
        }
    ]
)

# A12: Admin Account Settings
generate_4level_fta(
    "A12_Account_Settings_FTA.drawio",
    "4-Level Fault Tree Analysis: Admin Account Settings Module",
    "ADMIN ACCOUNT SETTINGS FAILURE\n(Level 0: System Failure)",
    [
        {
            "name": "Admin Profile Form & Validation\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Input Validation Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Admin full name empty\nor whitespace only",
                        "Admin email format invalid\nor domain not permitted"
                    ]
                },
                {
                    "name": "State Modification Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Profile form submit handler\nruntime exception",
                        "Success toast feedback alert\nfails to trigger"
                    ]
                }
            ]
        },
        {
            "name": "Session Storage Persistence\n(Level 1: Subsystem)",
            "gate": "OR",
            "sub_branches": [
                {
                    "name": "Incognito Session Loss\n(Level 2: Component)",
                    "gate": "AND",
                    "basic_events": [
                        "Admin edits profile details\nin private/incognito window",
                        "Browser tab reload flushes\nunpersisted sessionStorage"
                    ]
                },
                {
                    "name": "Session Synchronization Fault\n(Level 2: Component)",
                    "gate": "OR",
                    "basic_events": [
                        "Admin profile state out of sync\nwith parent navigation bar",
                        "sessionStorage.setItem throws\nquota exceeded error"
                    ]
                }
            ]
        }
    ]
)

print("\n=== All 24 4-Level Fault Tree Diagrams (with AND & OR logic gates) Successfully Generated ===")
