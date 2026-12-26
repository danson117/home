# 家庭學習語音流程

日期：2026-12-26  
電腦：屋企電腦  

適用：Alpha Learn、Karson Learn，包括詞語點讀書同詞語伙伴大冒險。呢份係之後跟嘅語音規矩。

## 普通新繁體中文

預設用 JMTL Qwen3-TTS 1.7B 香港粵語女聲 `hk_voice_343`。

- 模型：`jmtl/hk-cantonese-cc0-qwen3-tts-GGUF` v0.0.6，`q8_0`
- 語言：`zh`（粵語）
- 用戶揀過官方樣本「Cantonese, one paragraph (c11)」：https://huggingface.co/jmtl/hk-cantonese-cc0-qwen3-tts#samples
- c11 係 v0.0.5 樣本；v0.0.6 粵語沿用同一套權重

目標係之後喺 iPad 本機離線，為任意新輸入即時生成。屋企桌面已用本機 `hk_tts.py` 合成：聲線 `hk_voice_343`、實際 1x、試聽 28.48 秒。iPad 本機 Qwen 未做、未核實，亦未裝入學習頁。失敗就停，唔好靜靜雞改用其他聲。

## 要更高質、讀音更清楚、正式錄音、用返曉曼

改用 Microsoft 香港粵語女聲曉曼 `zh-HK-HiuMaanNeural`。

1. 喺先前嗰部電腦網上生成：每個唔同詞一段 MP3。
2. 檢查多音同可播放，先嵌入，方便離線撳。
3. 保留詞語、編號同進度。
4. 只換用戶要求嗰幾段，唔好成個 app 重做。

現有 399 個詞讀音保留：曉曼錄音，397 段 MP3 同 2 段 WAV（好動、好吃懶做）。

## 英文

用 ④ Kokoro `af_heart`。正常速度係實際 1x，唔好暗乘其他倍數。

出街 Alpha Learn **5.14**、Karson Learn **3.7** 英文已用本機 Heart。公開網站檔已核對。隔離 Edge 桌面模擬：離線直接讀新句、兩邊介面播放、標點開關都過。唔係真 iPad。

## 其他

- 拒絕 M5，唔當預設粵語聲。
- 之後若要再下載大型語音模型，先提供可播放嘅官方樣本；聽過先下載。唔好下載用唔著嘅模型。
- 唔寫敏感資料。

## 2026-12-26 核實

- 學習頁粵語仍播嵌入曉曼讀音。JMTL 未裝入學習頁。iPad 本機 Qwen 未做。
- 點讀書同遊戲各 399 段：397 MP3、2 WAV。
- 桌面 JMTL 已用本機 `hk_tts.py` 合成試聽。
- 英文 Heart 已喺 Alpha Learn 5.14、Karson Learn 3.7 出街。
