// ignition/modules/PizzaModule.ts
import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const PizzaModule = buildModule("PizzaModule", (m) => {
  // Deploy VirtualPizzaRestaurant (no constructor args; fixed token URI inside)
  const vpr = m.contract("VirtualPizzaRestaurant");
  // Deploy ETHLocker with VPR address
  const locker = m.contract("ETHLocker", [vpr]);

  return { vpr, locker };
});

export default PizzaModule;
