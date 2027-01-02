// Original Studio starter copy. This file is deliberately the sole source of
// prompts in the standalone package. User-imported third-party files remain local.
const item=(id:string,title:string,category:string,prompt:string)=>({id,title,category,prompts:[prompt],origin:'Studio 原创'})
export const starterCatalog={
  prompts:[
    item('studio-br-01','从目标到创作简报','创作策划','围绕 {{主题}} 给 {{受众}} 拟一份创作简报。分别列出受众已经知道什么、交付后要能做什么，以及需要核实的资料。不要虚构数据。'),
    item('studio-sh-01','把工艺拆成镜头','分镜制作','以 {{工艺}} 为主题，把从准备到完成的过程拆成四个镜头。逐镜写所见动作、拍摄距离、建议秒数与待补素材，避免虚构步骤。'),
    item('studio-qa-01','交付前核查','编辑校对','根据 {{交付目的}} 整理一份检查清单，分开事实待核实、素材授权、尺寸格式和客户确认四项。不给未验证的事项打勾。'),
    item('studio-ca-01','产品差异说明','产品写作','面向 {{读者}} 比较 {{选项}}。只使用我补充的规格，不推测价格，无法确认的差异保留问题。')
  ],
  'gpt-image-2':[
    item('studio-img-01','留白海报构图','视觉设计','为 {{主题}} 设计原创海报构图。主体放在右下三分之一，留出干净标题区，不生成品牌、标志或文字。'),
    item('studio-img-02','操作示意图','说明插画','以简洁双色线稿画出 {{动作}}，保留手部与工具的相对位置，用留白突出关键步骤，不加入文字或水印。'),
    item('studio-img-03','产品静物构图','产品视觉','用柔和侧光表现 {{产品}} 的材质和比例，置于无缝背景上；不添加包装声明或未提供的功能。'),
    item('studio-img-04','三格连续动作','连续画面','将 {{动作}} 拆成三格连续构图，保持主体轮廓、环境光和视角一致；每格只强调一个变化。')
  ]
}
