package com.example.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val DraftSenseDarkColorScheme = darkColorScheme(
    primary = ElectricCyan,
    onPrimary = ObsidianBg,
    primaryContainer = ElectricCyanDim,
    onPrimaryContainer = ElectricCyan,
    secondary = TacticalGold,
    onSecondary = ObsidianBg,
    secondaryContainer = TacticalGoldDim,
    onSecondaryContainer = TacticalGold,
    tertiary = CrimsonRed,
    onTertiary = Color.White,
    tertiaryContainer = CrimsonRedDim,
    onTertiaryContainer = CrimsonRed,
    background = ObsidianBg,
    onBackground = TextPrimary,
    surface = PanelSurface,
    onSurface = TextPrimary,
    surfaceVariant = PanelElevated,
    onSurfaceVariant = SlateMuted,
    outline = PanelBorder,
    outlineVariant = Color(0xFF1E293B),
    error = CrimsonRed,
    onError = Color.White
)

private val DraftSenseShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(20.dp)
)

@Composable
fun DraftSenseTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = DraftSenseDarkColorScheme,
        typography = DraftSenseTypography,
        shapes = DraftSenseShapes,
        content = content
    )
}
