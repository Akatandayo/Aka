/* =========================================================
   特殊能力データ（パワプロ2026-2027 準拠）
   t: 'B'=野手 / 'P'=投手
   k: 'g'=金特 / 'b'=青特 / 'br'=青赤特 / 'r'=赤特 / 'gr'=緑特
   up: 金特の下位にあたる青特（持っていると金特に昇格しやすい）
   upRank: 金特の下位にあたるランク制能力
   pos: 取得できる守備位置 / role: 取得できる投手の役割
   ========================================================= */
(function (G) {
  'use strict';
  const ABIL = {};
  function d(t, k, id, n, desc, opt) {
    ABIL[id] = Object.assign({ id: id, n: n, k: k, t: t, d: desc }, opt || {});
  }

  /* ---------------- 野手 金特 (39) ---------------- */
  d('B', 'g', 'archist', 'アーチスト', 'ホームラン性の打球が非常に出やすい', { up: 'powerHitter' });
  d('B', 'g', 'anseiki', '安打製造機', 'ヒット性の打球がとても出やすい', { up: 'average' });
  d('B', 'g', 'ikkyu', '一球入魂', '早いカウントでミート・パワー大幅アップ', { up: 'shokyu' });
  d('B', 'g', 'aceKiller', 'エースキラー', 'エース級投手相手にミート+15・パワー+15', { up: 'vsAce' });
  d('B', 'g', 'ohban', '大番狂わせ', '終盤の劣勢・同点でパワーがSになる', { up: 'igai' });
  d('B', 'g', 'gaikakuH', '外角必打', '外角攻めの投手を苦にせず打力アップ', { up: 'outcourse' });
  d('B', 'g', 'kajiba', '火事場の馬鹿力', '終盤負けているとミート+20・パワー+20', { up: 'gyakkyo' });
  d('B', 'g', 'kihaku', '気迫ヘッド', '際どい場面でセーフになりやすい', { up: 'headSlide' });
  d('B', 'g', 'gyakushu', '逆襲', '前の打席で抑えられた投手にミート+10・パワー+5', { up: 'revenge' });
  d('B', 'g', 'kyoufuManrui', '恐怖の満塁男', '満塁時にミート+20・パワー+20', { up: 'manrui' });
  d('B', 'g', 'kirikomi', '切り込み隊長', '走者なしでミート+15・パワー+10', { up: 'chanceMaker' });
  d('B', 'g', 'geijutsu', '芸術的流し打ち', '流し打ちでヒットが非常に出やすい', { up: 'nagashi' });
  d('B', 'g', 'kokakuho', '広角砲', '流し方向にも強い打球、本塁打アップ', { up: 'kokaku' });
  d('B', 'g', 'kokyuH', '高球必打', '高め攻めの投手を苦にせず打力アップ', { up: 'highball' });
  d('B', 'g', 'kosokuLaser', '高速レーザー', '外野からの返球で進塁を大きく阻止', { up: 'laser', pos: ['LF', 'CF', 'RF'] });
  d('B', 'g', 'konshin', '渾身の決勝打', '6回以降の勝ち越し機でミート+12', { up: 'kesshoda' });
  d('B', 'g', 'sasayaki', 'ささやき戦術', '捕手時、得点圏で相手打者ミート・パワー-5', { pos: ['C'] });
  d('B', 'g', 'jusensha', '重戦車', '本塁クロスプレーで生還しやすく失策も誘う', { up: 'homeTotsu' });
  d('B', 'g', 'seishinShichu', '精神的支柱', '出場でチームの打力・投手のコントロールアップ', { up: 'moodO' });
  d('B', 'g', 'daidaKami', '代打の神様', '代打時にミート+25・パワー+20', { up: 'daidaO' });
  d('B', 'g', 'teikyuH', '低球必打', '低め攻めの投手を苦にせず打力アップ', { up: 'lowball' });
  d('B', 'g', 'tetsuKabe', '鉄の壁', '捕手時、本塁への生還を大きく阻止', { up: 'homeShishu', pos: ['C'] });
  d('B', 'g', 'densetsuSayonara', '伝説のサヨナラ男', 'サヨナラの場面でミート+20・パワー+20', { up: 'sayonara' });
  d('B', 'g', 'trickster', 'トリックスター', '出塁すると投手のコントロールとスタミナを奪う', { up: 'kakuran' });
  d('B', 'g', 'naikakuH', '内角必打', '内角攻めの投手を苦にせず打力アップ', { up: 'incourse' });
  d('B', 'g', 'bazooka', 'バズーカ送球', '捕手時、盗塁を大きく阻止する', { pos: ['C'] });
  d('B', 'g', 'heatUp', 'ヒートアップ', '追い込まれるほど打力アップ（ミート・パワー+7）', { up: 'kyuchi' });
  d('B', 'g', 'hipparu', '引っ張り屋', '引っ張りで強い打球、本塁打アップ', { up: 'pull' });
  d('B', 'g', 'majutsu', '魔術師', '守備範囲が広く安打を大きく減らす', { up: 'shubiShokunin' });
  d('B', 'g', 'metta', 'メッタ打ち', '2安打以上で3打席目以降ミート+20・パワー+5', { up: 'katame' });
  d('B', 'g', 'rocket', 'ロケットスタート', '打ってからのスタートが非常に速く内野安打増', { up: 'naiyaAnda' });
  d('B', 'g', 'iatsuB', '威圧感（野手）', '自分と前打者の打席で投手の球速-2・コン-10', { up: 'sonzaiB' });
  d('B', 'g', 'shobushi', '勝負師', '得点圏でミート+20・パワー+15', { upRank: 'chance' });
  d('B', 'g', 'wanKiller', '左腕キラー', '左投手相手にミート+20・パワー+15', { upRank: 'vsL' });
  d('B', 'g', 'zuno', '球界の頭脳', '捕手時、投手のコン+15・スタミナ消費減', { upRank: 'catcher', pos: ['C'] });
  d('B', 'g', 'denko', '電光石火', '盗塁成功率が大幅アップ、投手を揺さぶる', { upRank: 'steal' });
  d('B', 'g', 'kosokuBase', '高速ベースラン', '走塁で先の塁を非常に陥れやすい', { upRank: 'run' });
  d('B', 'g', 'strikeSokyu', 'ストライク送球', '送球ミスがほぼ起きない', { upRank: 'throw' });
  d('B', 'g', 'tetsujin', '鉄人', '非常にケガをしにくい', { upRank: 'injury' });

  /* ---------------- 投手 金特 (28) ---------------- */
  d('P', 'g', 'abare', '暴れ球', '制球はやや不安定だが球威大、奪三振アップ', { up: 'are' });
  d('P', 'g', 'kaibutsuKyui', '怪物球威', '打たれても打球が非常に飛びにくい', { up: 'omoi' });
  d('P', 'g', 'kanzen', '完全燃焼', 'ピンチで能力大幅アップ（スタミナ消費増）', { up: 'zenkai' });
  d('P', 'g', 'gearChange', 'ギアチェンジ', '5回以降リード・同点で球速+2・コン+10', { up: 'yosho' });
  d('P', 'g', 'kyoiKire', '驚異の切れ味', '変化球のキレが大幅に増し空振り大幅アップ', { up: 'kire' });
  d('P', 'g', 'crossCannon', 'クロスキャノン', '対角線の投球で打者を大きく圧倒', { up: 'crossFire' });
  d('P', 'g', 'shubanryoku', '終盤力', '7回以降に球速+4・コン+10・変化量+2', { up: 'shiriagari', role: ['SP'] });
  d('P', 'g', 'shuhoKiller', '主砲キラー', '強打者相手に球速+3・変化量+1', { up: 'vsSlugger' });
  d('P', 'g', 'shoriHoshi', '勝利の星', '登板中、味方打者ミート+5・パワー+5', { up: 'kachiun' });
  d('P', 'g', 'seimitsu', '精密機械', '低めのコントロール大幅アップ、被弾減', { up: 'hikume' });
  d('P', 'g', 'choTouda', '超投打躍動', '好投で打撃、安打で投球が大きくアップ', { up: 'touda' });
  d('P', 'g', 'delayed', 'ディレイドアーム', '腕の振りが見えにくく非常に打ちにくい', { up: 'tamamochi' });
  d('P', 'g', 'tetsuwan', '鉄腕', '調子の影響をほとんど受けない');
  d('P', 'g', 'tokon', '闘魂', '終盤のピンチで能力アップ、威圧感が効かない', { up: 'toshi' });
  d('P', 'g', 'drK', 'ドクターK', '追い込むと球速+4・変化量+2、奪三振大幅アップ', { up: 'dassanshin' });
  d('P', 'g', 'dokonjo', 'ド根性', 'スタミナが切れても能力がほぼ落ちない', { up: 'konjo', role: ['SP'] });
  d('P', 'g', 'topGear', 'トップギア', '1回に球速+4・コン+13、2回もアップ', { up: 'tachiagari', role: ['SP'] });
  d('P', 'g', 'naikakuMuso', '内角無双', '内角のコントロール・球威が大幅アップ', { up: 'naikakuZeme' });
  d('P', 'g', 'highSpin', 'ハイスピンジャイロ', '直球が手元で大きく伸びる', { up: 'gyro' });
  d('P', 'g', 'hengen', '変幻自在', '直球と遅い変化球の組み合わせで能力大幅アップ', { up: 'kankyu' });
  d('P', 'g', 'hrGengin', '本塁打厳禁', '失投が真ん中に行かず被本塁打大幅減', { up: 'nigedama' });
  d('P', 'g', 'iatsuP', '威圧感（投手）', 'リリーフ時、相手打者ミート-10・パワー-10', { up: 'sonzaiP', role: ['RP', 'CP'] });
  d('P', 'g', 'kyoshinzo', '強心臓', '得点圏で球速+2・変化量+3', { upRank: 'pinch' });
  d('P', 'g', 'hidariKiller', '左キラー', '左打者相手に球速+3・コン+7', { upRank: 'vsLB' });
  d('P', 'g', 'fukutsu', '不屈の魂', '打ち込まれてもまず動揺しない', { upRank: 'uchare' });
  d('P', 'g', 'kaido', '怪童', 'ストレートのノビが大幅に良い', { upRank: 'nobi' });
  d('P', 'g', 'kugizuke', '走者釘付', 'クイック抜群で盗塁をほぼ許さない', { upRank: 'quick' });
  d('P', 'g', 'gasoline', 'ガソリンタンク', '疲れが非常に早く抜ける', { upRank: 'recover' });

  /* ---------------- 野手 青特 ---------------- */
  d('B', 'b', 'outcourse', 'アウトコースヒッター', '外角を打つのが得意');
  d('B', 'b', 'average', 'アベレージヒッター', 'ヒット性の打球が出やすい');
  d('B', 'b', 'igai', '意外性', '終盤の劣勢・同点でパワーがAになる');
  d('B', 'b', 'ibushi', 'いぶし銀', '終盤の得点圏でヒットが出やすい');
  d('B', 'b', 'incourse', 'インコースヒッター', '内角を打つのが得意');
  d('B', 'b', 'kakuran', 'かく乱', '出塁すると投手にプレッシャーを与える');
  d('B', 'b', 'katame', '固め打ち', '2安打以上で3打席目以降ミート+10・パワー+5');
  d('B', 'b', 'cut', 'カット打ち', '追い込まれても粘れる（三振減）');
  d('B', 'b', 'gyakkyo', '逆境◯', '終盤負けているとミート+15・パワー+15');
  d('B', 'b', 'kyuchi', '窮地◯', '追い込まれるほど打力アップ（ミート・パワー+4）');
  d('B', 'b', 'kesshoda', '決勝打', '6回以降の勝ち越し機でミート+5');
  d('B', 'b', 'kokaku', '広角打法', '流し方向にも強い打球');
  d('B', 'b', 'charge', '高速チャージ', 'バント処理がすばやく送りバントを阻止');
  d('B', 'b', 'sayonara', 'サヨナラ男', 'サヨナラの場面でパワー+15（得点圏ならミートも）');
  d('B', 'b', 'shubiShokunin', '守備職人', '熟練の守備で安打を減らす');
  d('B', 'b', 'shokyu', '初球◯', '早いカウントでミート+10・パワー+5');
  d('B', 'b', 'vsAce', '対エース◯', 'エース級投手相手にミート+10・パワー+10');
  d('B', 'b', 'vsStraight', '対ストレート◯', '速球派の投手を打つのがうまい');
  d('B', 'b', 'daidaO', '代打◯', '代打時にミート+15・パワー+15');
  d('B', 'b', 'vsBreak', '対変化球◯', '変化球が多彩な投手を打つのがうまい');
  d('B', 'b', 'dameoshi', 'ダメ押し', '終盤4点以上リードでパワー+10');
  d('B', 'b', 'chanceMaker', 'チャンスメーカー', '走者なしでミート+10・パワー+5');
  d('B', 'b', 'naiyaAnda', '内野安打◯', '打ってからのスタートが速く内野安打増');
  d('B', 'b', 'nagashi', '流し打ち', '流し打ちでヒットが出やすい');
  d('B', 'b', 'nebari', '粘り打ち', '追い込まれても粘れる（三振減・四球増）');
  d('B', 'b', 'highball', 'ハイボールヒッター', '高めを打つのが得意');
  d('B', 'b', 'powerHitter', 'パワーヒッター', 'ホームラン性の打球が出やすい');
  d('B', 'b', 'buntO', 'バント◯', 'バントがうまい');
  d('B', 'b', 'buntShokunin', 'バント職人', 'バントがとてもうまい');
  d('B', 'b', 'pull', 'プルヒッター', '引っ張りで強い打球');
  d('B', 'b', 'pressureRun', 'プレッシャーラン', '併殺崩しのスライディングで悪送球を誘う');
  d('B', 'b', 'headSlide', 'ヘッドスライディング', '際どい場面で頭から滑り込みセーフに');
  d('B', 'b', 'homeShishu', 'ホーム死守', '捕手時、本塁への生還を阻止', { pos: ['C'] });
  d('B', 'b', 'homeTotsu', 'ホーム突入', '激しい本塁突入で生還しやすい');
  d('B', 'b', 'multi', 'マルチ弾', 'その試合で本塁打を打った後パワー+10');
  d('B', 'b', 'manrui', '満塁男', '満塁時にミート+15・パワー+15');
  d('B', 'b', 'moodO', 'ムード◯', 'チームのムードが良くなり打力アップ');
  d('B', 'b', 'lineDrive', 'ラインドライブ', 'ライナー性の打球が出やすく長打増');
  d('B', 'b', 'revenge', 'リベンジ', '前の打席で抑えられた投手にミート+10');
  d('B', 'b', 'laser', 'レーザービーム', '外野からの鋭い返球で進塁を阻止', { pos: ['LF', 'CF', 'RF'] });
  d('B', 'b', 'lowball', 'ローボールヒッター', '低めを打つのが得意');
  d('B', 'b', 'killer', '球団キラー', '特定の球団相手にミート+10・パワー+10');
  d('B', 'b', 'sonzaiB', '存在感（野手）', '自分と前打者の打席で投手のコン-5');
  d('B', 'b', 'blocking', 'ブロッキング', '捕手時、ボールを後ろに逸らしにくい', { pos: ['C'] });
  d('B', 'b', 'framingO', 'フレーミング◯', '捕手時、投手のストライク判定を増やす', { pos: ['C'] });
  d('B', 'b', 'framingW', 'フレーミング◎', '捕手時、投手のストライク判定を大きく増やす', { pos: ['C'] });
  d('B', 'b', 'chojiri', '帳尻合わせ', '無安打で大量リード時、3打席目以降ミートアップ');
  d('B', 'b', 'sasayakiYaburi', 'ささやき破り', '相手捕手のささやき戦術を受けない');

  /* ---------------- 投手 青特 ---------------- */
  d('P', 'b', 'omoi', '重い球', '打たれても打球が飛びにくい');
  d('P', 'b', 'matagi', '回またぎ◯', 'リリーフで回をまたいでも疲れにくい', { role: ['RP', 'CP'] });
  d('P', 'b', 'kachiun', '勝ち運', '登板中、味方打者パワー+5');
  d('P', 'b', 'kankyu', '緩急◯', '直球と遅い変化球の組み合わせで能力アップ');
  d('P', 'b', 'kyusokuAntei', '球速安定', '平均球速+2');
  d('P', 'b', 'kire', 'キレ◯', '変化球のキレが良く空振りが増える');
  d('P', 'b', 'kinkyu', '緊急登板◯', 'イニング途中の登板でコン+10', { role: ['RP', 'CP'] });
  d('P', 'b', 'crossFire', 'クロスファイヤー', '対角線の投球で能力アップ');
  d('P', 'b', 'kensei', '牽制◯', '牽制がうまく盗塁されにくい');
  d('P', 'b', 'konjo', '根性◯', 'スタミナが切れても能力が落ちにくい', { role: ['SP'] });
  d('P', 'b', 'gyro', 'ジャイロボール', '直球が手元で伸びる');
  d('P', 'b', 'shiriagari', '尻上がり', '7回以降に球速・コン・変化量アップ', { role: ['SP'] });
  d('P', 'b', 'vsSlugger', '対強打者◯', '強打者相手に球速+2・変化量+1');
  d('P', 'b', 'vsRunner', '対ランナー◯', '一塁・一三塁でコン+5');
  d('P', 'b', 'dakyuHanno', '打球反応◯', 'ピッチャー返しの処理がうまい');
  d('P', 'b', 'tachiagari', '立ち上がり◯', '1回に球速+4・コン+13、2回も少しアップ', { role: ['SP'] });
  d('P', 'b', 'dassanshin', '奪三振', '追い込むと球速+2・変化量+1');
  d('P', 'b', 'tamamochi', '球持ち◯', '球持ちが良く打ちにくい');
  d('P', 'b', 'toshi', '闘志', '終盤のピンチで能力アップ、威圧感が効かない');
  d('P', 'b', 'touda', '投打躍動', '好投で打撃、安打で投球がアップ');
  d('P', 'b', 'naikakuZeme', '内角攻め', '内角のコントロールアップ');
  d('P', 'b', 'naturalShoot', 'ナチュラルシュート', '直球が自然にシュートしゴロが増える');
  d('P', 'b', 'nigedama', '逃げ球', '失投が真ん中に行きにくく被弾減');
  d('P', 'b', 'hikume', '低め◯', '低めのコントロールアップ');
  d('P', 'b', 'massura', '真っスラ', '直球が自然にスライドし芯を外す');
  d('P', 'b', 'yosho', '要所◯', '終盤リード時に球速+2・コン+5');
  d('P', 'b', 'release', 'リリース◯', '球種でフォームが変わらず打ちにくい');
  d('P', 'b', 'sonzaiP', '存在感（投手）', 'リリーフ時、相手打者ミート-5・パワー-5', { role: ['RP', 'CP'] });
  d('P', 'b', 'strikeSenko', 'ストライク先行', 'ストライクが先行し四球が減る');
  d('P', 'b', 'anzenken', '安全圏◯', '4点以上リードでコン+8');
  d('P', 'b', 'hikeshi', '火消し', '失点後の走者ありで球速・変化量アップ');

  /* ---------------- 青赤特（長所と短所がある） ---------------- */
  d('P', 'br', 'are', '荒れ球', '的を絞らせず三振増、ただし四球も増える');
  d('P', 'br', 'goroP', 'ゴロピッチャー', 'ゴロが増え被弾減、ただしゴロ安打は増える');
  d('P', 'br', 'zenkai', '全開', 'ピンチで能力アップ、スタミナ消費増');
  d('P', 'br', 'chikaraHaibun', '力配分', '弱い打者に手を抜きスタミナ節約（能力少しダウン）');
  d('P', 'br', 'flyP', 'フライボールピッチャー', 'フライが増え三振少し増、被弾も増える');
  d('P', 'br', 'poker', 'ポーカーフェイス', '動揺しにくいが、疲れても続投させられやすい');
  d('B', 'br', 'akkyu', '悪球打ち', 'ボール球にも手が出る（三振減・四球減）');
  d('B', 'br', 'deadball', '死球集中', '投手の失投が死球になりやすい（長打減）');

  /* ---------------- 野手 赤特 ---------------- */
  d('B', 'r', 'error', 'エラー', '得点圏で守備ミスしやすい');
  d('B', 'r', 'sanshin', '三振', '追い込まれるとミート-20');
  d('B', 'r', 'senpuki', '扇風機', '追い込まれるとミート-30');
  d('B', 'r', 'heisatsu', '併殺', '一塁走者がいるとゴロを打ちやすい');
  d('B', 'r', 'moodX', 'ムード✕', 'チームのムードが悪くなり打力ダウン');
  d('B', 'r', 'kokusaiX', '国際大会✕', '大舞台（優勝決定シリーズ）で能力ダウン');

  /* ---------------- 投手 赤特 ---------------- */
  d('P', 'r', 'ippatsu', '一発', '失投が真ん中に行きやすく被弾増');
  d('P', 'r', 'karui', '軽い球', '打たれると打球が飛びやすい');
  d('P', 'r', 'yonkyu', '四球', '3ボールでコン-20、四球増');
  d('P', 'r', 'shootKaiten', 'シュート回転', '直球がシュート回転し打たれやすい');
  d('P', 'r', 'nukedama', '抜け球', '直球が時々高めに抜ける');
  d('P', 'r', 'slowStarter', 'スロースターター', '1回に球速-4・コン-13、2回もダウン', { role: ['SP'] });
  d('P', 'r', 'sunzen', '寸前', '勝利目前（9回リード）で球速-2・コン-10');
  d('P', 'r', 'vsRunnerX', '対ランナー✕', '一塁・一三塁でコン-5');
  d('P', 'r', 'tanki', '短気', '動揺するとさらにコン-10');
  d('P', 'r', 'makeun', '負け運', '登板中、味方打者パワー-5');
  d('P', 'r', 'rancho', '乱調', '3回以降、回の始めに突然コン-20になることがある', { role: ['SP'] });
  d('P', 'r', 'nomi', 'ノミの心臓', '得点圏で変化量-3');
  d('P', 'r', 'ballSenko', 'ボール先行', '投球がボールゾーンに行きやすく四球増');
  d('P', 'r', 'glassHeart', 'ガラスのハート', '打たれるととても動揺しやすい');

  /* ---------------- 緑特（作戦・性格） ---------------- */
  d('P', 'gr', 'sokyuChushin', '速球中心', '速球中心の配球（三振やや減・被弾やや減）');
  d('P', 'gr', 'henkaChushin', '変化球中心', '変化球中心の配球（三振やや増・四球やや増）');
  d('P', 'gr', 'tempo', 'テンポ◯', 'テンポが良く味方の守備が締まる');
  d('P', 'gr', 'posL', '投球位置左', 'プレートの左端に立つ（左打者に少し強い）');
  d('P', 'gr', 'posR', '投球位置右', 'プレートの右端に立つ（右打者に少し強い）');
  d('P', 'gr', 'pCondS', '投手調子安定', '調子の波が小さい');
  d('P', 'gr', 'pCondX', '投手調子極端', '調子の波が大きい');
  d('B', 'gr', 'kyoshinTayo', '強振多用', '強振が多い（本塁打・三振ともに増）');
  d('B', 'gr', 'meetTayo', 'ミート多用', 'ミート打ちが多い（三振減・本塁打減）');
  d('B', 'gr', 'sekkyokuDaho', '積極打法', '積極的に打つ（四球減・ヒット微増）');
  d('B', 'gr', 'shinchoDaho', '慎重打法', '慎重に打つ（四球増・三振微増）');
  d('B', 'gr', 'sekkyokuTorui', '積極盗塁', '盗塁を多く仕掛ける');
  d('B', 'gr', 'shinchoTorui', '慎重盗塁', '盗塁を控える');
  d('B', 'gr', 'sekkyokuSorui', '積極走塁', '先の塁を積極的に狙う');
  d('B', 'gr', 'sekkyokuShubi', '積極守備', '積極的な守備（安打減、失策少し増）');
  d('B', 'gr', 'senkyugan', '選球眼', 'ボールの見極めが良く四球が増える');
  d('B', 'gr', 'teamPlayO', 'チームプレイ◯', '進塁打・犠打がうまい');
  d('B', 'gr', 'teamPlayX', 'チームプレイ✕', '進塁打・犠打が苦手');
  d('B', 'gr', 'fullShutsujo', 'フル出場', '代打を出されない');
  d('B', 'gr', 'bCondS', '野手調子安定', '調子の波が小さい');
  d('B', 'gr', 'bCondX', '野手調子極端', '調子の波が大きい');
  d('B', 'gr', 'ninkimono', '人気者', '観客動員が増える');
  d('B', 'gr', 'omatsuri', 'お祭り男', '開幕戦・優勝決定シリーズでミート+10・パワー+5');
  d('B', 'gr', 'haruOtoko', '春男', '3〜5月の試合でミート+10・パワー+5');
  d('B', 'gr', 'natsuOtoko', '夏男', '7〜8月の試合でミート+10・パワー+5');
  d('B', 'gr', 'akiOtoko', '秋男', '9月以降の試合でミート+10・パワー+5');
  d('B', 'gr', 'kokusaiO', '国際大会◯', '大舞台（優勝決定シリーズ）で能力アップ');

  /* ---------------- ランク制（A〜G）。A〜C=青, D=なし, E〜G=赤 ---------------- */
  const RANK_ABIL = {
    chance: { n: 'チャンス', t: 'B', d: '得点圏での打撃力' },
    vsL: { n: '対左投手', t: 'B', d: '左投手との対戦' },
    catcher: { n: 'キャッチャー', t: 'B', d: '投手の能力を引き出す（捕手のみ）', pos: ['C'] },
    steal: { n: '盗塁', t: 'B', d: '盗塁のうまさ' },
    run: { n: '走塁', t: 'B', d: '走塁のうまさ' },
    throw: { n: '送球', t: 'B', d: '送球ミスのしにくさ' },
    pinch: { n: '対ピンチ', t: 'P', d: '得点圏での投球' },
    vsLB: { n: '対左打者', t: 'P', d: '左打者との対戦' },
    uchare: { n: '打たれ強さ', t: 'P', d: '打たれても動揺しにくい' },
    nobi: { n: 'ノビ', t: 'P', d: 'ストレートの伸び' },
    quick: { n: 'クイック', t: 'P', d: '盗塁の阻止' },
    injury: { n: 'ケガしにくさ', t: 'X', d: 'ケガのしにくさ' },
    recover: { n: '回復', t: 'X', d: '疲れの取れやすさ' }
  };
  const RANK_KEYS_B = ['chance', 'vsL', 'catcher', 'steal', 'run', 'throw', 'injury', 'recover'];
  const RANK_KEYS_P = ['pinch', 'vsLB', 'uchare', 'nobi', 'quick', 'injury', 'recover'];
  const RANK_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  // A=+3 … D=0 … G=-3
  function rankVal(letter) { const i = RANK_LETTERS.indexOf(letter || 'D'); return i < 0 ? 0 : 3 - i; }
  function rankLetter(v) { return RANK_LETTERS[3 - Math.max(-3, Math.min(3, v))]; }

  /* ---------------- 排他・相殺の関係 ----------------
     同じグループ内で、別サイドの能力は同時に持てない。
     赤特は同グループの青/金を持っていると付かない。
     青/金を得ると同グループの赤特は消える（治る）。 */
  const EXCL = [
    [['pull', 'hipparu'], ['kokaku', 'kokakuho']],
    [['highball', 'kokyuH'], ['lowball', 'teikyuH']],
    [['incourse', 'naikakuH'], ['outcourse', 'gaikakuH']],
    [['lineDrive'], ['powerHitter', 'archist']],
    [['kyoshinTayo'], ['meetTayo']],
    [['sekkyokuDaho'], ['shinchoDaho']],
    [['sekkyokuTorui'], ['shinchoTorui']],
    [['teamPlayO'], ['teamPlayX']],
    [['bCondS'], ['bCondX']],
    [['pCondS'], ['pCondX'], ['tetsuwan']],
    [['sokyuChushin'], ['henkaChushin']],
    [['posL'], ['posR']],
    [['goroP'], ['flyP']],
    [['naturalShoot'], ['massura'], ['shootKaiten']],
    [['framingO'], ['framingW']],
    [['buntO'], ['buntShokunin']],
    [['moodO', 'seishinShichu'], ['moodX']],
    [['kokusaiO'], ['kokusaiX']],
    [['nebari', 'cut'], ['sanshin', 'senpuki']],
    [['sanshin'], ['senpuki']],
    [['strikeSokyu'], ['error']],
    [['omoi', 'kaibutsuKyui'], ['karui']],
    [['kachiun', 'shoriHoshi'], ['makeun']],
    [['nigedama', 'hrGengin'], ['ippatsu']],
    [['tachiagari', 'topGear'], ['slowStarter']],
    [['yosho', 'gearChange'], ['sunzen']],
    [['vsRunner'], ['vsRunnerX']],
    [['strikeSenko'], ['ballSenko', 'yonkyu']],
    [['ballSenko'], ['yonkyu']],
    [['kyoshinzo'], ['nomi']],
    [['fukutsu', 'poker'], ['glassHeart', 'tanki']],
    [['glassHeart'], ['tanki']],
    [['hikume', 'seimitsu'], ['nukedama']],
    [['kensei', 'kugizuke'], []],
    [['are', 'abare'], ['seimitsu']],
    [['zenkai', 'kanzen'], ['chikaraHaibun']]
  ];

  // 金特の昇格マップ（下位 → 金）
  const UPGRADE = {};
  const UPGRADE_RANK = {};
  Object.keys(ABIL).forEach(function (id) {
    const a = ABIL[id];
    if (a.up) UPGRADE[a.up] = id;
    if (a.upRank) UPGRADE_RANK[a.upRank] = id;
  });

  // 種類表示名
  const KIND_NAME = { g: '金特', b: '青特', br: '青赤特', r: '赤特', gr: '緑特' };

  function listBy(t, k) {
    return Object.keys(ABIL).filter(function (id) { return ABIL[id].t === t && ABIL[id].k === k; });
  }

  G.DS_ABIL = {
    ABIL: ABIL, RANK_ABIL: RANK_ABIL, RANK_KEYS_B: RANK_KEYS_B, RANK_KEYS_P: RANK_KEYS_P,
    RANK_LETTERS: RANK_LETTERS, rankVal: rankVal, rankLetter: rankLetter,
    EXCL: EXCL, UPGRADE: UPGRADE, UPGRADE_RANK: UPGRADE_RANK, KIND_NAME: KIND_NAME, listBy: listBy
  };
})(typeof window !== 'undefined' ? window : globalThis);
