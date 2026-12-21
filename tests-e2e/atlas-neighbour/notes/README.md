---
type: guide
---

# Сосед фикстуры

Шесть заметок: каждая связана с соседней прозой и с корпусом инструмента через границу. Отношения между ними объявлены в `.kbdd/data/entities/`.

<!-- kbdd:begin id=steps-guarded -->
<!-- generated from .kbdd/data/entities/steps.yaml by kbdd — edits inside this block are overwritten -->

```mermaid
flowchart TD
    subgraph step["Шаги"]
        direction LR
        s_boundary["Граница"]
        s_bases["Несколько баз"]
        s_app["Приложение"]
    end
    subgraph check["Проверки"]
        direction LR
        c_project["База как проект"]
        c_atlas["Атлас"]
        c_layers["Слои"]
    end
    c_project -- "сторожит" --> s_boundary
    c_project -- "сторожит" --> s_bases
    c_atlas -- "сторожит" --> s_bases
    c_atlas -- "сторожит" --> s_app
    c_layers -- "сторожит" --> s_app
    c_layers -- "сторожит" --> s_boundary
```

- [Граница](boundary-links.md)
- [Несколько баз](many-bases.md)
- [Приложение](application.md)
- [База как проект](base-is-project.md)
- [Атлас](one-atlas.md)
- [Слои](layers.md)

<!-- kbdd:end id=steps-guarded -->
