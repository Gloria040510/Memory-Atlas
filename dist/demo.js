import { copy } from './language.js';
import { fromJSON } from './importers.js';
import { cluster, profileSession } from './analysis.js';

const examples = [
  [
    1,
    copy("What AlphaFold changed", '从 AlphaFold 看科学发现'),
    copy("Why all the interest in AI for Science? What did AlphaFold change about protein structure prediction?", 'AI for Science 到底为什么会火？AlphaFold 在蛋白质结构预测里解决了什么问题？'),
    copy("More accurate predictions give researchers a starting point for hypotheses they can test in the lab.", 'AlphaFold 提高了蛋白质结构预测的准确率，让研究者能把更多时间留给假设和实验验证。'),
  ],
  [
    3,
    copy("The project on my résumé", '简历里的项目如何表达'),
    copy("How do I explain my part in a project during an interview? I still need to finish my résumé.", '面试时怎么讲清楚我负责的项目？之后要修改我的面试简历。'),
    copy("The STAR method gives the story a shape: situation, task, action and result.", 'STAR 法则可以帮你把情境、任务、行动和结果讲完整。'),
  ],
  [
    4,
    copy("Duration and bond risk", '久期与债券风险'),
    copy("How should I think about bond duration? Why is Macaulay Duration measured in years?", '我该怎么理解债券的 Duration？Macaulay Duration 为什么能用时间衡量？'),
    copy("Macaulay Duration is the average time to receive a bond’s cash flows, weighted by present value. Modified duration estimates price sensitivity to yield.", 'Macaulay Duration 是按现金流现值加权的平均回收时间。修正久期近似衡量价格对收益率变动的敏感程度。'),
  ],
  [
    6,
    copy("The opening shot", '写一个让人停下来的开场'),
    copy("What makes an opening hook work in a short video? I need to review three openings I saved.", '小红书短视频怎样写开场钩子？有空再看三个短视频的开场。'),
    copy("Try showing the result first. The ending should deliver what the first shot promises.", '可以先给结果，再回到具体情境。叙事结构里，开场承诺的内容要在结尾兑现。'),
  ],
  [
    7,
    copy("Learning to remember", '记忆与复盘'),
    copy("Why do I feel like I never really learned it? Could spaced repetition and the Feynman technique help?", '我为什么总觉得自己没有真正学会？想继续试试间隔重复和费曼学习法。'),
    copy("Spacing gives you time to forget a little. Explaining the idea aloud shows you where the gaps are.", '间隔重复安排回忆的时间。费曼学习法用解释来暴露理解里的空白。'),
  ],
  [
    9,
    copy("From structure to discovery", '从蛋白质结构到生成'),
    copy("Why all the interest in AI for Science? How do researchers judge a prediction?", 'AI for Science 到底为什么会火？如果用扩散模型生成蛋白质，怎样评估结果？'),
    copy("A plausible structure is a starting point. Researchers still need independent evidence before drawing a conclusion.", '生成看起来合理的结构只是一步，还需要验证稳定性、功能和可合成性。'),
  ],
  [
    11,
    copy("Screening and adverse selection", 'Screening 与逆向选择'),
    copy("How does screening reduce adverse selection? I still don’t understand the self-selection constraint.", 'Screening 模型如何缓解逆向选择？我还没搞懂 Screening 的自选择约束。'),
    copy("Each type chooses the contract that suits it. A menu works when both participation and incentive constraints hold.", '不同类型根据自己的收益选择契约。设计菜单时要满足参与约束和激励相容约束。'),
  ],
  [
    12,
    copy("A career in private equity", '我适合一级投资吗'),
    copy("Would I enjoy private equity? How do I show judgment in an interview?", '我适不适合做一级投资？面试时如何举例说明判断力？'),
    copy("Look back at the research, conversations and decisions you enjoyed enough to keep doing.", '一级投资的工作会在研究、沟通和决策间切换，先回顾哪种任务最能持续吸引你。'),
  ],
  [
    14,
    copy("Storyboarding a short film", '一条短视频的分镜'),
    copy("How can visual storytelling improve a short video? What makes an opening hook work?", '小红书短视频的分镜怎样服务视觉叙事？如何写好开场钩子？'),
    copy("Give each shot a job: raise a question, show evidence or reveal the outcome.", '把画面分工为提出问题、提供证据和呈现结果，可以减少解释负担。'),
  ],
  [
    16,
    copy("Studying without my notes", '复盘我的学习方法'),
    copy("Why do I feel like I never really learned it? How can I practise recall with spaced repetition?", '我为什么总觉得自己没有真正学会？间隔重复里要怎样设计回忆练习？'),
    copy("Close the notebook. Write the idea from memory, then check what you left out.", '先合上笔记，尝试写出核心概念，再用原材料校对遗漏。'),
  ],
  [
    17,
    copy("Reading a crystal as a graph", '图神经网络与材料发现'),
    copy("How do graph neural networks represent crystals in AI for Science? I need to review a materials discovery paper.", 'AI for Science 中图神经网络怎样表示材料晶体？后面要看图神经网络在材料发现中的论文。'),
    copy("Atoms can be nodes and their local relationships can be edges.", '图神经网络可以用原子作节点，用邻接关系表达局部结构。'),
  ],
  [
    19,
    copy("Where LBO returns come from", 'LBO 的回报从哪里来'),
    copy("What drives the returns on a leveraged buyout? Does beta affect valuation?", '杠杆收购 LBO 的回报由什么驱动？Beta 会影响估值吗？'),
    copy("Exit valuation, cash flow and debt repayment shape equity returns. Beta measures another kind of risk.", '退出估值、现金流与偿债路径共同影响股权回报。Beta 属于另外一类风险度量。'),
  ],
  [
    21,
    copy("Describing a failure", '行为面试的表达练习'),
    copy("Would I enjoy private equity? How should I discuss a failure in a behavioral interview? I need to prepare an example.", '我适不适合做一级投资？行为面试要怎么讲一次失败？之后要准备行为面试。'),
    copy("Use the STAR method to explain the feedback you received and the specific change you made.", '用 STAR 法则把反馈和后续改进说清楚，具体到你做了什么。'),
  ],
  [
    22,
    copy("Telling a story on screen", '把体验写成可展示的故事'),
    copy("How could I use visual storytelling in a video about my conversations with AI?", '给小红书短视频写一个关于 AI 对话的脚本，怎么把视觉叙事带进去？'),
    copy("Let the footage show one real exploration. Save the narration for the moment your understanding changed.", '让画面展示一次真实的探索过程，旁白留给你重新理解了什么。'),
  ],
  [
    23,
    copy("Designing a second brain", '把对话整理成第二大脑'),
    copy("Project: Memory Atlas. How should a second brain record my attention budget? I need to review my unfinished reading.", '项目：Memory Atlas。第二大脑应该怎样记录我的注意力？后面要整理笔记里的未完成阅读。'),
    copy("Link concepts to their original conversations so you can recover the context as well as the idea.", '记忆图谱可以连接讨论过的主题和概念，回到对话时保留当时的上下文。'),
  ],
  [
    25,
    copy("Evidence and AI for Science", '实验数据与 AI for Science'),
    copy("How does literature retrieval fit into AI for Science? Why do generative models still need experimental data?", 'AI for Science 里怎么做文献检索？为什么生成模型还需要实验数据？'),
    copy("Trace each claim to its source, then compare the prediction with experimental evidence.", '用文献检索建立可查证的证据链，再把实验设计与模型预测联起来。'),
  ],
  [
    27,
    copy("Revisiting bond duration", '回到债券久期'),
    copy("How can I compare two bonds using duration? Why can bonds with the same maturity have different durations?", '如何用 Duration 比较两个债券？为什么同样期限的债券久期不同？'),
    copy("Coupons and yields change the present-value distribution of the cash flows.", '不同票息和收益率会改变现金流现值的分布，因此改变久期。'),
  ],
  [
    29,
    copy("Where my attention went", '记录注意力的去向'),
    copy("How can a second brain help me review this month’s attention budget?", '如何用第二大脑和记忆图谱复盘这个月的注意力？'),
    copy("Mark the questions you returned to on different days, then follow each one back to the original conversation.", '把相隔几天还会回来的问题标记出来，再沿着关联节点翻回原来的片段。'),
  ],
];

export function sampleArchive() {
  const now = new Date();
  const sessions = fromJSON(
    examples.map(([day, title, user, assistant], index) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (29 - day));
      date.setHours(11, 0, 0, 0);
      return {
        id: 'demo-' + index,
        title,
        date: date.toISOString(),
        messages: [
          { role: 'user', content: user },
          { role: 'assistant', content: assistant },
        ],
      };
    }),
  ).map((session) => profileSession(session, true));
  const { groups, metrics } = cluster(sessions);
  return { sessions, groups, metrics, edits: {}, revision: 0 };
}
