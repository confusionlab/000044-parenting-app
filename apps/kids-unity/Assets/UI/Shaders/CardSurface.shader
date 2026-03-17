Shader "UI/ConfusionLab/CardSurface"
{
    Properties
    {
        [PerRendererData] _MainTex ("Sprite Texture", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _PaperTex ("Paper Texture", 2D) = "gray" {}
        _PaperIntensity ("Paper Intensity", Range(0, 1)) = 0
        _PaperTileSize ("Paper Tile Size", Vector) = (256, 256, 0, 0)
        _StencilComp ("Stencil Comparison", Float) = 8
        _Stencil ("Stencil ID", Float) = 0
        _StencilOp ("Stencil Operation", Float) = 0
        _StencilWriteMask ("Stencil Write Mask", Float) = 255
        _StencilReadMask ("Stencil Read Mask", Float) = 255
        _ColorMask ("Color Mask", Float) = 15
    }

    SubShader
    {
        Tags
        {
            "Queue" = "Transparent"
            "IgnoreProjector" = "True"
            "RenderType" = "Transparent"
            "PreviewType" = "Plane"
            "CanUseSpriteAtlas" = "True"
        }

        Stencil
        {
            Ref [_Stencil]
            Comp [_StencilComp]
            Pass [_StencilOp]
            ReadMask [_StencilReadMask]
            WriteMask [_StencilWriteMask]
        }

        Cull Off
        Lighting Off
        ZWrite Off
        ZTest [unity_GUIZTestMode]
        Blend SrcAlpha OneMinusSrcAlpha
        ColorMask [_ColorMask]

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 2.0

            #include "UnityCG.cginc"
            #include "UnityUI.cginc"

            sampler2D _MainTex;
            sampler2D _PaperTex;
            fixed4 _Color;
            float4 _MainTex_ST;
            float4 _ClipRect;
            float _PaperIntensity;
            float4 _PaperTileSize;

            struct appdata_t
            {
                float4 vertex : POSITION;
                float4 color : COLOR;
                float2 texcoord : TEXCOORD0;
            };

            struct v2f
            {
                float4 vertex : SV_POSITION;
                fixed4 color : COLOR;
                float2 texcoord : TEXCOORD0;
                float4 worldPosition : TEXCOORD1;
                float2 localPosition : TEXCOORD2;
            };

            v2f vert(appdata_t v)
            {
                v2f o;
                o.vertex = UnityObjectToClipPos(v.vertex);
                o.texcoord = TRANSFORM_TEX(v.texcoord, _MainTex);
                o.color = v.color * _Color;
                o.worldPosition = v.vertex;
                o.localPosition = v.vertex.xy;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                fixed4 spriteTex = tex2D(_MainTex, i.texcoord);
                float spriteAlpha = spriteTex.a * i.color.a;
                float spriteValue = dot(spriteTex.rgb, fixed3(0.299, 0.587, 0.114));

                float2 tileSize = max(_PaperTileSize.xy, float2(1.0, 1.0));
                float2 paperUv = frac(i.localPosition / tileSize);
                float paperSample = tex2D(_PaperTex, paperUv).r;
                float paperDelta = (paperSample - 0.5) * 2.0 * _PaperIntensity;

                fixed3 baseColor = i.color.rgb;
                fixed3 shadedColor = saturate(baseColor * spriteValue * (1.0 + paperDelta));
                fixed4 color = fixed4(shadedColor, spriteAlpha);

                #ifdef UNITY_UI_CLIP_RECT
                color.a *= UnityGet2DClipping(i.worldPosition.xy, _ClipRect);
                #endif

                return color;
            }
            ENDCG
        }
    }
}
