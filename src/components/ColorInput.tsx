import { colorSwatchHex, rgbStringFromHex } from "../utils/format";

interface ColorInputProps {
  id: string;
  value: string;
  colorHex: string;
  onChangeText: (nextText: string) => void;
  onChangeHex: (nextHex: string) => void;
  savedSwatches?: Record<string, string>;
  listId?: string;
  placeholder?: string;
  textAriaLabel: string;
  pickerAriaLabel: string;
  required?: boolean;
}

export function ColorInput({
  id,
  value,
  colorHex,
  onChangeText,
  onChangeHex,
  savedSwatches,
  listId,
  placeholder = "VD: Đen, Xanh bơ...",
  textAriaLabel,
  pickerAriaLabel,
  required,
}: ColorInputProps) {
  const resolvedHex = colorSwatchHex(value, colorHex, savedSwatches);
  const rgbText = rgbStringFromHex(resolvedHex);

  const handleTextChange = (nextText: string) => {
    onChangeText(nextText);
    const key = nextText.trim().toLowerCase();
    const matchedSaved = savedSwatches?.[key];
    if (matchedSaved && !colorHex) {
      onChangeHex(matchedSaved);
    }
  };

  return (
    <div className="color-input-combo">
      <input
        type="color"
        className="color-picker-swatch"
        aria-label={pickerAriaLabel}
        title={`Chọn màu RGB (${resolvedHex.toUpperCase()} · ${rgbText})`}
        value={resolvedHex}
        onChange={(e) => onChangeHex(e.target.value.toLowerCase())}
      />
      <input
        id={id}
        type="text"
        list={listId}
        className="color-combo-text"
        aria-label={textAriaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => handleTextChange(e.target.value)}
        required={required}
      />
    </div>
  );
}
