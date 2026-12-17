const typeBaseValues = {
  Car: 18000,
  SUV: 26000,
  Van: 22000,
  Truck: 42000,
  Motorcycle: 5000,
  Other: 12000
};

const conditionMultipliers = {
  Excellent: 1.15,
  Good: 1,
  Fair: 0.82,
  Poor: 0.62
};

export function estimateScrapValue({ vehicleType = "Car", year, condition = "Fair", fuelType = "Petrol" }) {
  const age = Math.max(0, new Date().getFullYear() - Number(year));
  const ageFactor = Math.max(0.35, 1 - age * 0.035);
  const fuelFactor = fuelType === "Electric" ? 1.12 : fuelType === "Hybrid" ? 1.06 : 1;
  const amount = (typeBaseValues[vehicleType] ?? typeBaseValues.Other)
    * (conditionMultipliers[condition] ?? conditionMultipliers.Fair)
    * ageFactor
    * fuelFactor;

  return Math.round(amount / 100) * 100;
}
