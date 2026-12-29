import type { InterfaceKind } from "@plaios/microfrontend";
import {
  BookMarked,
  Brain,
  Compass,
  Database,
  FileText,
  Inbox,
  KeyRound,
  Radio,
  Route,
  Send,
  ShieldCheck,
  Workflow,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type Kind = InterfaceKind;
export interface DiagramNode { kind: Kind; x: number; y: number; w: number; h: number; wide?: boolean }
export interface DiagramEdge { from: Kind; to: Kind; d: string; label: string; lx: number; ly: number; quiet?: boolean }

export const KIND_INFO: Record<Kind, { label: string; icon: LucideIcon; role: string }> = {
  input: { label: "Inputs", icon: Inbox, role: "Messages in" },
  memory: { label: "Memory", icon: BookMarked, role: "Scoped recall" },
  orchestrator: { label: "Orchestrator", icon: Route, role: "Plans the turn" },
  agent: { label: "Agent loop", icon: Workflow, role: "Runs the plan" },
  output: { label: "Outputs", icon: Send, role: "Deliver replies" },
  context: { label: "Context", icon: FileText, role: "Adds evidence" },
  discovery: { label: "Discovery", icon: Compass, role: "Indexes tools" },
  approvals: { label: "Approvals", icon: ShieldCheck, role: "Checks calls" },
  action: { label: "Actions", icon: Wrench, role: "Run tools" },
  system1: { label: "System 1", icon: Zap, role: "Classifies" },
  system2: { label: "System 2", icon: Brain, role: "Generates" },
  events: { label: "Events", icon: Radio, role: "Share facts" },
  database: { label: "Database", icon: Database, role: "Tables scoped to an instance" },
  env: { label: "Environment", icon: KeyRound, role: "Declared settings and secrets" },
};

export const NODES: DiagramNode[] = [
  { kind: "input", x: 20, y: 210, w: 150, h: 64 },
  { kind: "memory", x: 215, y: 210, w: 150, h: 64 },
  { kind: "orchestrator", x: 410, y: 210, w: 150, h: 64 },
  { kind: "agent", x: 605, y: 210, w: 150, h: 64 },
  { kind: "output", x: 800, y: 210, w: 140, h: 64 },
  { kind: "context", x: 215, y: 60, w: 150, h: 64 },
  { kind: "discovery", x: 410, y: 60, w: 150, h: 64 },
  { kind: "approvals", x: 605, y: 60, w: 150, h: 64 },
  { kind: "action", x: 800, y: 60, w: 140, h: 64 },
  { kind: "system1", x: 410, y: 370, w: 150, h: 64 },
  { kind: "system2", x: 605, y: 370, w: 150, h: 64 },
  { kind: "events", x: 800, y: 370, w: 140, h: 64 },
  { kind: "database", x: 20, y: 470, w: 455, h: 50, wide: true },
  { kind: "env", x: 485, y: 470, w: 455, h: 50, wide: true },
];

export const EDGES: DiagramEdge[] = [
  { from: "input", to: "memory", d: "M170 242H213", label: "request", lx: 192, ly: 232 },
  { from: "memory", to: "orchestrator", d: "M365 242H408", label: "recall", lx: 387, ly: 232 },
  { from: "orchestrator", to: "agent", d: "M560 242H603", label: "plan", lx: 582, ly: 232 },
  { from: "agent", to: "output", d: "M755 242H798", label: "reply", lx: 777, ly: 232 },
  { from: "context", to: "agent", d: "M290 124C290 192 630 142 630 208", label: "after routing", lx: 375, ly: 155 },
  { from: "orchestrator", to: "discovery", d: "M485 210V126", label: "searches", lx: 485, ly: 148 },
  { from: "agent", to: "discovery", d: "M652 210C652 155 530 180 530 126", label: "gets by id", lx: 593, ly: 158 },
  { from: "agent", to: "approvals", d: "M710 210V126", label: "host checks", lx: 710, ly: 162 },
  { from: "approvals", to: "action", d: "M755 92H798", label: "allow", lx: 777, ly: 82 },
  { from: "action", to: "discovery", d: "M870 60V47Q870 32 855 32H500Q485 32 485 47V58", label: "host registers a descriptor", lx: 680, ly: 23, quiet: true },
  { from: "orchestrator", to: "system1", d: "M470 274V368", label: "judgments", lx: 470, ly: 322 },
  { from: "orchestrator", to: "system2", d: "M530 274C530 330 630 318 645 368", label: "fallback", lx: 590, ly: 318 },
  { from: "agent", to: "system2", d: "M700 274V368", label: "functions", lx: 700, ly: 322 },
  { from: "agent", to: "events", d: "M735 274C735 333 870 310 870 368", label: "host reports outcomes", lx: 815, ly: 316, quiet: true },
  { from: "memory", to: "database", d: "M290 274V468", label: "graph", lx: 290, ly: 372 },
  { from: "input", to: "database", d: "M95 274V468", label: "job state", lx: 95, ly: 372, quiet: true },
  { from: "env", to: "system2", d: "M680 470V436", label: "settings", lx: 680, ly: 455, quiet: true },
];

/** One ordinary owner turn. Guest and local routes can skip parts of this path. */
export const MESSAGE_PATH = "M170 242H800";
