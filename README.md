# MARTINAISE · 马丁内斯黄昏港

> 海把城市含在嘴里，像含着一枚生锈的硬币。

一个以《极乐迪斯科》马丁内斯港口为灵感的程序化 Three.js 互动港景。单文件、无外部贴图，用真实的各向异性桑原（Kuwahara）滤波做出厚涂油画质感。

**[在线预览 →](https://zyxszml.github.io/disco-elysium-martinaise/)**

![马丁内斯黄昏港](preview.jpg)

## 交互

- **拖拽**：环视港口
- **滚轮 / 双指捏合**：缩放
- **双击**：回到默认机位
- **SOUND**：开启或关闭程序化潮声、风与低频环境声
- **ABOUT**：查看创作说明与参考链接
- **Esc**：关闭说明面板

## 画面与实现

- 建筑、栈桥、船、地形、木纹、剥落墙面、水面与云全部程序化生成，运行时不请求任何外部图片。
- 分层码头、仓库、右侧尖塔、单桅帆船与防波堤构成纵深；暖金侧逆光、冷紫补光、体积雾与 bloom 叠出黄昏空气。
- 自定义 GLSL 天空与水面着色器；水面使用 Reflector 实时反射，外加程序化雾团与灯晕。
- 桌面端 3×3 桑原核（4 象限 × 9 采样 = 36 taps），移动端自动降为 2×2（16 taps）；保留画布颗粒与宽笔触调制。
- 静态几何按材质合并，控制 draw call；响应式布局适配桌面与手机。
- 只有 Three.js r169 通过 unpkg CDN 载入；其余 CSS、JS、纹理与音频全部内联。首次打开需要联网。

## 本地运行

直接打开 `index.html` 也可以；更稳妥的方式是起一个静态服务器：

```bash
python -m http.server 8000
```

然后访问 <http://localhost:8000>。

## 说明

非官方同人作品，与 ZA/UM 无关联，仅作三维与着色器练习。《极乐迪斯科》及其概念原画版权归 ZA/UM 所有。

参考：

- [Martinaise skyline — official concept artwork (Fan wiki archive)](https://discoelysium.fandom.com/wiki/File:Martinaise_skyline.jpg)
- [Disco Elysium Soundtrack + Artbook — Steam](https://store.steampowered.com/app/1173140/Disco_Elysium__Soundtrack_and_Artbook/)
- [ZA/UM — Fishing Village Concept Art (Wayback Machine)](https://web.archive.org/web/20191222023205/http://zaumstudio.com/2016/06/29/fishing-village-concept-art/)
