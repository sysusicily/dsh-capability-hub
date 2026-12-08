---
name: skill-authoring
description: 按 frontmatter 与 kebab-case 约定编写可被 DSH 发现的 Skill。
---

# Skill 编写约定

## 目录结构

```text
my-skill/
└── SKILL.md
```

## Frontmatter

```yaml
---
name: my-skill
description: 一句话说明何时使用这个 Skill。
---
```

- `name` 必须与目录名一致，使用小写 kebab-case。
- `description` 要写触发场景，避免只写功能名。
- 正文写清步骤、输入、输出与边界；不要包含明文密钥。
- 单文件 Skill 也可以直接安装为 `<name>.md`。

## 安装

把目录或文件放到 `$DSH_HOME/skills`，或在能力中心的安装弹窗选择 Skill，再通过“本地 / 压缩包”安装（支持目录、单文件、Git 与 zip/tar.gz/tgz/tar）。停用不会删除文件，卸载会移动到插件自己的 trash 目录并支持 5 秒撤销。
