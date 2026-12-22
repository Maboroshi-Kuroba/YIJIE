/** 自动更新用到的共享类型（主进程、预加载、渲染层共用，不依赖 Node / Electron）。 */

export type UpdateMode = 'installed' | 'portable' | 'dev';

export type UpdatePhase =
  | 'idle'        // 还没检查
  | 'disabled'    // 开发模式 / 非打包环境不检查
  | 'checking'
  | 'latest'      // 已是最新
  | 'available'   // 发现新版本，未开始下载
  | 'downloading'
  | 'downloaded'  // 已下载并通过校验，等待重启安装
  | 'installing'
  | 'error';

export interface UpdateFile {
  url: string;
  size?: number;
  sha256?: string;
}

export interface UpdateManifest {
  version: string;
  notes: string;
  pubDate: string;
  files: {
    setup?: UpdateFile;
    portable?: UpdateFile;
  };
}

export interface UpdateConfig {
  /** 更新源：本地目录 / file:// / http(s) 地址（指向目录或 latest.json） */
  feed: string;
  autoCheck: boolean;
  autoDownload: boolean;
}

export interface UpdateLatest {
  version: string;
  notes: string;
  pubDate: string;
  size: number;
}

export interface UpdateProgress {
  received: number;
  total: number;
  /** 0~100；总大小未知时为 0 */
  percent: number;
}

export interface UpdateState {
  phase: UpdatePhase;
  current: string;
  mode: UpdateMode;
  /** 实际生效的更新源（环境变量优先时会与 config.feed 不同） */
  feed: string;
  /** 更新源是否能在界面里修改（被环境变量固定时为 false） */
  feedEditable: boolean;
  config: UpdateConfig;
  latest: UpdateLatest | null;
  progress: UpdateProgress | null;
  message: string;
  checkedAt: number | null;
  /** 是否支持更新（只有打包后的安装版 / 便携版可以） */
  supported: boolean;
}
