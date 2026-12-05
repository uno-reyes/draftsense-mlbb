package com.example.ui.theme

import androidx.compose.ui.graphics.Color

// DraftSense MLBB Esports Obsidian HUD Palette
val ObsidianBg = Color(0xFF0A0E17)
val PanelSurface = Color(0xFF121826)
val PanelElevated = Color(0xFF182235)
val PanelBorder = Color(0xFF25324B)
val SlateMuted = Color(0xFF94A3B8)
val SlateSubtle = Color(0xFF64748B)
val TextPrimary = Color(0xFFF1F5F9)

// Team & Semantic Accents
val ElectricCyan = Color(0xFF00E5FF)
val ElectricCyanDim = Color(0xFF083344)
val CrimsonRed = Color(0xFFFF2A5F)
val CrimsonRedDim = Color(0xFF4C0519)
val TacticalGold = Color(0xFFF5B700)
val TacticalGoldDim = Color(0xFF422006)
val EmeraldWin = Color(0xFF10B981)
val EmeraldDim = Color(0xFF064E3B)
val VioletFlex = Color(0xFFA855F7)
val AmberWarn = Color(0xFFF59E0B)

fun parseHexColor(hex: String?, fallback: Color = ElectricCyan): Color {
    if (hex.isNullOrBlank()) return fallback
    return try {
        val clean = hex.trim().removePrefix("#")
        val value = clean.toLong(16)
        when (clean.length) {
            6 -> Color((0xFF000000L or value).toInt())
            8 -> Color(value.toInt())
            else -> fallback
        }
    } catch (_: Exception) {
        fallback
    }
}
