# Google Colab GPU Training Notebooks

1. **`Colab_1_Multilingual_XLM_RoBERTa_FineTuning.ipynb`**
   - Upload to Google Colab (`Runtime -> Change runtime type -> T4 / L4 / A100 GPU`) and click **Run all**.
   - Downloads `Tobi-Bueck/customer-support-tickets`, performs strict Stratified 70/15/15 split before tokenization, fine-tunes `xlm-roberta-base`, calibrates temperature on the Validation set, evaluates on English/Multilingual Test Set + Egyptian/MSA Arabic Holdout Benchmark, exports `xlm_roberta_onnx.zip`, and auto-downloads it.
   - Unzip the downloaded `xlm_roberta_onnx.zip` into `../models/xlm_roberta_onnx/`.

2. **`Colab_2_Package_Damage_Vision_Classifier.ipynb`**
   - Upload to Google Colab GPU and click **Run all**.
   - Downloads `amerii/damaged-and-intact-packages` via `kagglehub`, splits strictly into 70/15/15 (`damaged` vs `intact`), fine-tunes `MobileNetV3-Small` / `ResNet18` (with ONNX export `(1, 3, 224, 224)`), evaluates Macro-F1 & Confusion Matrix, exports `package_damage_onnx.zip`, and auto-downloads it.
   - Unzip the downloaded `package_damage_onnx.zip` into `../models/package_damage_onnx/`.
