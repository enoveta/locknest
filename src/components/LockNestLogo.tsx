import React from 'react';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';

type Props = {
  /** Width in points; the height follows the logo's shape. */
  size?: number;
};

/**
 * LockNest's logo: a padlock shaped like an egg, kept safe in a woven nest.
 * Same drawing as assets/brand/locknest-mark.svg.
 */
export function LockNestLogo({ size = 96 }: Props) {
  return (
    <Svg width={size} height={(size * 432) / 512} viewBox="0 40 512 432" accessibilityLabel="LockNest logo">
      <Defs>
        <LinearGradient id="egg" x1="0.2" y1="0" x2="0.6" y2="1">
          <Stop offset="0" stopColor="#8FD0FF" />
          <Stop offset="0.5" stopColor="#4DA3FF" />
          <Stop offset="1" stopColor="#2B63D9" />
        </LinearGradient>
        <LinearGradient id="shackle" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#5EE7FF" />
          <Stop offset="1" stopColor="#3D8BFF" />
        </LinearGradient>
        <LinearGradient id="bowl" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFC46A" />
          <Stop offset="1" stopColor="#D9822E" />
        </LinearGradient>
        <ClipPath id="bowlClip">
          <Path d="M92 322 Q256 372 420 322 Q408 432 256 436 Q104 432 92 322 Z" />
        </ClipPath>
      </Defs>

      <Path d="M206 236 V150 a50 50 0 0 1 100 0 V236" fill="none" stroke="url(#shackle)" strokeWidth={28} strokeLinecap="round" />

      <Path d="M104 320 Q256 284 408 320" fill="none" stroke="#A65A1C" strokeWidth={16} strokeLinecap="round" />
      <Path d="M86 310 L118 318" stroke="#A65A1C" strokeWidth={9} strokeLinecap="round" />
      <Path d="M426 306 L394 318" stroke="#A65A1C" strokeWidth={9} strokeLinecap="round" />

      <Path d="M256 160 C312 160 352 250 352 308 C352 362 310 398 256 398 C202 398 160 362 160 308 C160 250 200 160 256 160 Z" fill="url(#egg)" />
      <Ellipse cx={222} cy={232} rx={16} ry={36} fill="#FFFFFF" opacity={0.25} transform="rotate(18 222 232)" />

      <Circle cx={256} cy={282} r={19} fill="#07111D" />
      <Path d="M245 292 L267 292 L261 330 L251 330 Z" fill="#07111D" />

      <Path d="M92 322 Q256 372 420 322 Q408 432 256 436 Q104 432 92 322 Z" fill="url(#bowl)" />
      <G clipPath="url(#bowlClip)" fill="none" strokeLinecap="round">
        <Path d="M80 352 Q256 400 432 352" stroke="#B8661F" strokeWidth={7} />
        <Path d="M90 384 Q256 428 422 384" stroke="#B8661F" strokeWidth={7} />
        <Path d="M118 330 Q200 380 250 440" stroke="#FFD48A" strokeWidth={6} opacity={0.8} />
        <Path d="M394 330 Q312 380 262 440" stroke="#FFD48A" strokeWidth={6} opacity={0.8} />
        <Path d="M170 344 Q228 392 330 438" stroke="#C9742A" strokeWidth={5} />
        <Path d="M342 344 Q284 392 182 438" stroke="#C9742A" strokeWidth={5} />
      </G>
      <Path d="M92 322 Q256 372 420 322" fill="none" stroke="#FFD27F" strokeWidth={12} strokeLinecap="round" />
      <Path d="M70 330 L104 326" stroke="#E8923A" strokeWidth={8} strokeLinecap="round" />
      <Path d="M442 334 L408 326" stroke="#E8923A" strokeWidth={8} strokeLinecap="round" />
    </Svg>
  );
}
