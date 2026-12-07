export interface CrashDiagnosis {
  code: string;
  title: string;
  severity: "critical" | "warning";
  cause: string;
  suggestion: string;
  actionLabel?: string;
}

const RULES: Array<{
  pattern: RegExp;
  result: CrashDiagnosis;
}> = [
  {
    pattern: /OutOfMemoryError|Java heap space|GC overhead limit exceeded/i,
    result: {
      code: "ERR_JVM_OOM",
      title: "JVM 堆内存耗尽 (OutOfMemoryError)",
      severity: "critical",
      cause: "当前实例分配的最大内存 (-Xmx) 不足以承载已装载的模组或高清材质包。",
      suggestion: "建议前往「02 实例库 → 独立参数」将内存调高 2 GB（大型整合包建议 6~8 GB）。",
      actionLabel: "前往调整内存",
    },
  },
  {
    pattern: /UnsupportedClassVersionError|class file version 65|class file version 61/i,
    result: {
      code: "ERR_JAVA_MISMATCH",
      title: "Java 运行时版本不匹配",
      severity: "critical",
      cause: "Minecraft 1.20.5+ 需要 Java 21，1.18~1.20.4 需要 Java 17，1.16.5 及更早版本需要 Java 8。",
      suggestion: "建议前往「07 系统 → Java 运行时矩阵」检查并一键安装对应版本的 Java。",
      actionLabel: "检查 Java 环境",
    },
  },
  {
    pattern: /MixinApplyError|MixinTransformerError|NoSuchMethodError|Sodium.*Indium/i,
    result: {
      code: "ERR_MOD_CONFLICT",
      title: "模组 Mixin 注入或渲染接口冲突",
      severity: "critical",
      cause: "存在两个模组修改了同一底层方法，或某前置模组（如 Sodium / Fabric API）版本过旧。",
      suggestion: "前往「02 实例库 → Mod 槽位」一键更新待升级模组，或使用物理拨杆二分排查冲突 Mod。",
      actionLabel: "前往 Mod 槽位",
    },
  },
  {
    pattern: /MissingModException|ModResolutionException|Requires .* to be installed/i,
    result: {
      code: "ERR_MISSING_DEP",
      title: "缺少必选前置模组依赖",
      severity: "critical",
      cause: "部分已安装模组声明了必选前置库（如 Fabric API、GeckoLib、Architectury），但当前实例未安装。",
      suggestion: "前往「03 资源库」搜索报错中提示的前置模组名称并一键装载。",
      actionLabel: "前往资源库补全",
    },
  },
  {
    pattern: /GLFW error 65542|WGL: The driver does not appear to support OpenGL|Pixel format not accelerated/i,
    result: {
      code: "ERR_OPENGL_DRIVER",
      title: "显卡 OpenGL 驱动异常或未调用独显",
      severity: "warning",
      cause: "系统未能初始化 OpenGL 上下文，通常由核显驱动过旧或未给 javaw.exe 分配高性能独显导致。",
      suggestion: "请更新 NVIDIA / AMD / Intel 显卡驱动，并在 Windows 图形设置中将 javaw.exe 设为高性能模式。",
    },
  },
];

export function analyzeCrashLog(rawText: string): CrashDiagnosis[] {
  if (!rawText.trim()) return [];
  const hits: CrashDiagnosis[] = [];
  for (const rule of RULES) {
    if (rule.pattern.test(rawText)) {
      hits.push(rule.result);
    }
  }
  return hits;
}
