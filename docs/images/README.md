# Updating the Cellarium screenshots

The [project README](../../README.md) shows the built-in fictional example. Keep the demo labels, units and model status visible. Use an isolated browser profile and the Mac app’s named scenes. Avoid desktop screenshots, private inputs, session keys and file dialogs.

## Mac app

With a release build available, run the following from the repository root. The named scenes render offscreen without starting the engine or downloading weights.

```sh
app=cellgemma/macos/target/release/cellarium
out=$(mktemp -d)
printf '%s\n' '[{"t":0.2,"type":"tap","key":"table-tab"}]' > "$out/table.json"

"$app" --scene demo --snap "$out/mac-chart.png" --size 1024x688 --scale 2 --theme light --settle
"$app" --scene demo --snap "$out/mac-table.png" --size 1024x688 --scale 2 --theme light --settle \
  --script "$out/table.json" --at 0.6
"$app" --scene first-run --snap "$out/mac-models.png" --size 1080x778 --scale 2 --theme light --settle
printf 'Review images in %s\n' "$out"
```

## Browser

Run the [browser preview](../../README.md#try-the-browser-preview) in a fresh Chromium profile. Use a 1140 × 1400 viewport with a device scale factor of 1.5. Select **Reject all**, keep **Example data** and the synthetic sample selected, then choose **Run example**. Capture the `.workbench` element as `browser.png` in the same temporary folder. Confirm the chart includes eight fictional genes and the **Demo data** label.

## Review and replace

Inspect the PNGs before copying anything into the repository. Convert each approved capture with the WebP command-line tools. For example, to replace the chart, run the following from the repository root.

```sh
cwebp -lossless -exact -m 6 "$out/mac-chart.png" -o docs/images/mac-chart.webp
```

Review the rendered README at phone and desktop widths. Update the image descriptions and example values if the interface changes. The [banner](cellarium.svg) is a self-contained SVG illustration based on the app icon.
