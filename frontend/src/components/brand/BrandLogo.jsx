const SRC = {
  logo: '/brand/endurance-logo.jpg',
  mark: '/brand/endurance-mark.jpg',
};

export default function BrandLogo({
  variant = 'logo',
  className = '',
  alt = 'Endurance Fitness Club',
}) {
  return (
    <img
      src={SRC[variant] || SRC.logo}
      alt={alt}
      className={className}
      draggable={false}
    />
  );
}
