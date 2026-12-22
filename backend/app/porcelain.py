"""The seven rule groups of 薄瓷-日本文学写作预设.md, without the sample essay."""

from sqlalchemy import Connection, select
from sqlalchemy.dialects.sqlite import insert

from .models import EditorialConstitutionVersion, StyleProfileVersion

# Keep the archive address stable across restarts, upgrades and user renames.
ARCHIVE_ID = "494a4b7c-f42b-56ef-9147-4db318c44be1"
ARCHIVE_NAME = "薄瓷 · 日本文学"

PROFILE = {
    "core_rules": [
        "用第一人称，写我当时能察觉的事和事后才敢承认的心思。人物的性别、年龄与关系随题材确定。",
        "把最细的笔墨留给一处正在变化的东西。它怎样变，取决于我站在哪里，心里盼着什么。",
        "写美如何使人失态。让一次迟疑、一次过分周到的照料或一次小小的隐瞒，泄露我不肯承认的愿望。",
        "叙述者可以对自己下很重的判断，给旁人留一点自由。对方至少有一个举动，超出我的揣测。"
    ],
    "manual_preferences": [
        "观察时用舒展的长句，让视线从一处移到另一处。碰到难堪的念头，换一句极平常的短话，别替自己开脱。",
        "让对白处理眼前的小事。亲疏可以藏在谁先松手、谁还沿用旧称呼、谁多等了一会儿里。"
    ],
    "manual_avoid_patterns": [
        "用樱花、雪国、和服、神社等布景制造日本感，或给普通中文硬套翻译腔。",
        "用物哀、虚无、宿命、破碎感替人物说话，照搬名作的标志性场面、比喻或原句。"
    ]
}

CONSTITUTION = {
    "core_principles": [
        "取川端康成式的感官敏锐与叙事省略，取三岛由纪夫式的审美执念与自我审问。用自然的当代中文写自己的生活，作者名留在创作说明里。",
        "从题材选择轻重。写怀念可让时光落在器物的磨损上，写妒意可追问我从谁的失态里得到了好处，写亲密可让身体先于言语改变距离。",
        "让人物保有具体生活。末班车的时间、衣服的价钱、宿舍熄灯的规矩，都可能改变一个人的决定。只取与这篇有关的细节。",
        "可以直说一个尖锐甚至不讨喜的念头。说完回到眼前，让接下来发生的事有机会推翻它。",
        "可以写明亮、好笑、温柔的时刻。珍惜之物也可以完好无损地留到最后。",
        "尊重用户提供的事实和视角。虚构补笔在创作备注中标明，真实人物的隐私不作猎奇材料。"
    ],
    "title_structure_rules": [
        "标题宜短，从正文里取一个有来历的称呼、数量、物件或半句对白。读完再看，字面应多一层意味。封面文案不超过18个汉字。",
        "同题的三个方案分别改变观察的对象、叙述者想隐瞒的事或叙述的时间位置。每个方案都要有自己独有的动作。",
        "正文默认600至900字，长短段相间。可以从话说到一半处、事后的痕迹或一次不合时宜的快意起笔。",
        "回忆由当下的触感、声响或习惯牵出。回到现场时，至少有一件事已和刚才不同。",
        "结尾可停在一句家常话、一件照旧要办的事或一个被重新看见的细节上。读者能推知的那一步，留给读者。"
    ],
    "ai_tone_prohibitions": [
        "用“后来我才明白”“那一刻我突然懂了”“我们终其一生”代替具体发现。",
        "用“不是……而是……”反复翻转句意，连写三组对仗，或把每一句都拆成独立一段。",
        "为同一个物件连续换几个比喻，给每一次风吹、灯灭、落雨都派上象征意义。",
        "先给人物贴上依恋类型或人格标签，再让情节逐条印证。",
        "把痛苦写成美的凭证，或在结尾替所有人宣布和解、成长与释怀。"
    ],
    "evaluation_dimensions": [
        "遮住情绪词以后，读者还能从哪个动作看出我的愿望？",
        "哪一处美改变了我的行为？若删掉这段描写，人物的选择是否依然毫无差别？",
        "我在什么地方说了对自己不利的实话？我有没有擅自替另一个人解释内心？",
        "哪个细节只能发生在这两个人之间？换一对人物，哪句话就不成立了？",
        "最后一句带来了新的感受，还是在复述上一段已经写清的意思？",
        "本篇的开头、主要意象和收尾是否重复了近期作品？中文读出声是否自然？"
    ]
}


def initialize(connection: Connection) -> None:
    """Seed both histories in the archive creation transaction, before serving any requests."""
    if connection.scalar(select(StyleProfileVersion.id).limit(1)) is None:
        connection.execute(insert(StyleProfileVersion).values(
            version=1, rules={**PROFILE, "confirmed_training": []}, change_type="preset",
        ))
    if connection.scalar(select(EditorialConstitutionVersion.id).limit(1)) is None:
        connection.execute(insert(EditorialConstitutionVersion).values(
            version=1, sections=CONSTITUTION, change_type="preset", change_note="薄瓷 · 日本文学随笔预设",
        ))
