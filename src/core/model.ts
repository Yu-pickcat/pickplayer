/** 规范模型：四平台最终都归一到这一套结构，引擎只认它。 */

export interface Project {
  name: string;
  stage: { width: number; height: number };
  /** 平台标识，用于语义档案 */
  platform: Platform;
  scenes: Scene[];
  /** 全部角色（按 id 索引） */
  actorMap: Map<string, Actor>;
  /** 当前场景 id（官方 scenes.currentSceneId） */
  currentSceneId: string;
  styles: Map<string, Style>;
  audios: Map<string, AudioAsset>;
  variables: Map<string, Variable>;
  lists: Map<string, { id: string; name: string; value: unknown[] }>;
  broadcasts: Map<string, Broadcast>;
  procedures: Map<string, Procedure>;
  /** 解析过程中的问题，进体检报告 */
  issues: Issue[];
}

export type Platform = 'kn' | 'k4' | 'k3';

export interface Scene {
  id: string;
  name: string;
  actorIds: string[];
  currentStyleId: string;
  styles: string[];
  scripts: Script[];
}

export interface Actor {
  id: string;
  name: string;
  /** 舞台坐标：原点在舞台中心，x 向右，y 向上 */
  x: number;
  y: number;
  /** 百分比，100 = 原始尺寸 */
  scale: number;
  /** 角度，0 = 朝右 */
  rotation: number;
  visible: boolean;
  styles: string[];
  currentStyleId: string;
  scripts: Script[];
}

export interface Style {
  id: string;
  name: string;
  url: string;
  /** 旋转中心相对造型中心的偏移（官方单位，Y 轴向上） */
  centerPoint: { x: number; y: number };
}

export interface AudioAsset {
  id: string;
  name: string;
  url: string;
}

export interface Variable {
  id: string;
  name: string;
  value: unknown;
  isGlobal: boolean;
}

export interface Broadcast {
  id: string;
  name: string;
}

export interface ProcedureParam {
  /** 调用时输入的键（官方 param id） */
  id: string;
  /** 显示名，procedures_2_parameter 的 param_name 字段 */
  name: string;
  /** Number / String / Bool / Actor / Label 等 */
  kind: string;
}

export interface Procedure {
  id: string;
  name: string;
  params: ProcedureParam[];
  /** 过程定义体的第一条语句 */
  body: Block | null;
}

/** 一根脚本 = 一个帽子积木 + 语句体 */
export interface Script {
  id: string;
  /** 帽子积木类型，如 self_listen / sprite_on_tap / on_clone_start */
  hat: string;
  /** 帽子积木的输入值（如广播名） */
  hatInputs: Record<string, unknown>;
  body: Block | null;
  /** 原始积木节点，供回退解释器与调试 */
  raw: unknown;
}

/** 语句块链式结构：body 内部的 next 链 */
export interface Block {
  type: string;
  id: string;
  /** 表达式输入，已简化成值或子块 */
  inputs: Record<string, InputValue>;
  /** 语句体：C 形积木的子语句链 */
  statements: Record<string, Block | null>;
  /** 字段值（下拉框等） */
  fields: Record<string, string>;
  /** 官方 mutation 原文（过程调用/定义的 def_id、参数声明都在这里） */
  mutation?: string;
  next: Block | null;
}

export type InputValue = { kind: 'literal'; value: unknown } | { kind: 'block'; block: Block };

export type IssueLevel = 'ok' | 'approx' | 'unverified' | 'unsupported';

export interface Issue {
  level: IssueLevel;
  message: string;
  block?: string;
  actor?: string;
}
