# 齿间

一个手机优先的刷牙动画引导网页。支持手动和电动牙刷、2／3／4 分钟、牙面与区域提示，以及本地保存设置。

```sh
npm install
npm run dev
```

在终端显示的地址打开网页。`npm run build` 会检查 TypeScript 并生成生产构建。

刷牙时浏览器支持的话会保持屏幕常亮；切换应用或锁屏时计时自动暂停。电动模式使用通用电动牙刷指导，并不连接牙刷。默认两分钟和清洁所有牙面的建议参考 [NHS](https://www.nhs.uk/live-well/healthy-teeth-and-gums/how-to-keep-your-teeth-clean/)；具体每区和牙面的时长是应用的引导安排。牙医或牙刷制造商的个人建议优先。

手动模式的改良巴氏法示意包括轻微振动后向牙冠拂刷，依据 [刷牙方法综述](https://pmc.ncbi.nlm.nih.gov/articles/PMC11654539/)；前牙内侧与咬合面另作提示。
